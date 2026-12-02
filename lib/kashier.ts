/**
 * Kashier Server-Side API Client for Bok Bok
 *
 * Implements Payment Sessions V3 API (Hosted Checkout) with multi-currency
 * support and live conversion rates to EGP for all Bok Bok supported markets.
 */
import crypto from 'crypto'
import { type CurrencyCode } from '@/lib/geo/markets'

export interface KashierCustomer {
  name: string
  email: string
  reference: string
  phone?: string
}

export interface CreateSessionParams {
  order: string // booking reference (e.g. "BK-1234")
  amount: number // charged in EGP
  currency?: string // default EGP
  merchantRedirect: string
  serverWebhook?: string
  failureRedirect?: boolean
  customer: KashierCustomer
  display?: 'en' | 'ar'
  expireMinutes?: number
}

export interface KashierSessionResponse {
  status: string
  sessionUrl: string
  sessionId?: string
  _id?: string
  merchantId?: string
  order?: string
  amount?: number
  currency?: string
  [key: string]: unknown
}

export interface KashierSessionDetails {
  status: 'CREATED' | 'PAID' | 'FAILED' | 'EXPIRED' | 'ABANDONED' | string
  order?: string
  amount?: number
  currency?: string
  transactionId?: string
  paymentStatus?: string
  sessionId?: string
  _id?: string
  customer?: {
    reference?: string
    email?: string
    name?: string
  }
  declinedReason?: string
  [key: string]: unknown
}

export interface ExchangeRateResponse {
  success: boolean
  timestamp: number
  base: string
  date: string
  rates: Record<string, number>
}

function getBaseUrl(): string {
  const mode = process.env.KASHIER_MODE?.toLowerCase()
  return mode === 'live'
    ? 'https://api.kashier.io'
    : 'https://test-api.kashier.io'
}

function getFepBaseUrl(): string {
  const mode = process.env.KASHIER_MODE?.toLowerCase()
  return mode === 'live'
    ? 'https://fep.kashier.io'
    : 'https://test-fep.kashier.io'
}

function getApiKey(): string {
  const key = process.env.KASHIER_API_KEY
  if (!key) throw new Error('KASHIER_API_KEY is not configured')
  return key.trim()
}

function getSecretKey(): string {
  const secret = process.env.KASHIER_SECRET_KEY
  if (!secret) throw new Error('KASHIER_SECRET_KEY is not configured')
  return secret.trim()
}

function getMerchantId(): string {
  const mid = process.env.KASHIER_MERCHANT_ID
  if (!mid) throw new Error('KASHIER_MERCHANT_ID is not configured')
  return mid.trim()
}

// ---------------------------------------------------------------------------
// Per-Currency In-Memory Rate Cache (15-minute TTL)
// ---------------------------------------------------------------------------
const _rateCache = new Map<string, { rate: number; fetchedAt: number }>()
const RATE_CACHE_TTL_MS = 15 * 60 * 1000 // 15 minutes

/**
 * Fetch the live exchange rate from Kashier to EGP.
 * Public endpoint — unauthenticated.
 *
 * @param from Source currency (e.g. SAR, USD, AED, KWD, QAR, BHD, OMR)
 * @param to   Target currency (default EGP)
 */
export async function getExchangeRate(
  from: CurrencyCode | string = 'USD',
  to: CurrencyCode | string = 'EGP',
): Promise<number> {
  const normalizedFrom = from.toUpperCase()
  const normalizedTo = to.toUpperCase()

  if (normalizedFrom === normalizedTo) {
    return 1
  }

  const cacheKey = `${normalizedFrom}_${normalizedTo}`
  const cached = _rateCache.get(cacheKey)
  if (cached && Date.now() - cached.fetchedAt < RATE_CACHE_TTL_MS) {
    return cached.rate
  }

  const baseUrl = getBaseUrl()
  const url = `${baseUrl}/v3/payment/exchange-rate?from=${encodeURIComponent(normalizedFrom)}&to=${encodeURIComponent(normalizedTo)}`

  const response = await fetch(url, { method: 'GET' })

  if (!response.ok) {
    const errorText = await response.text()
    console.error(`Kashier exchange-rate lookup failed (${normalizedFrom} → ${normalizedTo}):`, response.status, errorText)
    throw new Error(`Exchange rate lookup failed: ${response.status}`)
  }

  const data = (await response.json()) as ExchangeRateResponse

  if (!data.success || typeof data.rates?.[normalizedTo] !== 'number') {
    console.error(`Kashier exchange-rate unexpected response for ${normalizedFrom}:`, data)
    throw new Error(`Exchange rate not available for ${normalizedFrom} → ${normalizedTo}`)
  }

  const rate = data.rates[normalizedTo]
  _rateCache.set(cacheKey, { rate, fetchedAt: Date.now() })

  return rate
}

/**
 * Convert a foreign currency amount to EGP using Kashier's live exchange rate.
 * Returns the EGP amount rounded to 2 decimal places.
 */
export async function convertToEGP(
  amount: number,
  currency: CurrencyCode | string = 'EGP',
): Promise<{
  egpAmount: number
  rate: number
  fromCurrency: string
}> {
  const normCurrency = currency.toUpperCase()
  if (normCurrency === 'EGP') {
    return { egpAmount: Math.round(amount * 100) / 100, rate: 1, fromCurrency: 'EGP' }
  }

  const rate = await getExchangeRate(normCurrency, 'EGP')
  const egpAmount = Math.round(amount * rate * 100) / 100
  return { egpAmount, rate, fromCurrency: normCurrency }
}

/**
 * Create a Kashier Payment Session (Hosted Checkout).
 * Returns session object containing sessionUrl for browser redirect.
 */
export async function createPaymentSession(
  params: CreateSessionParams,
): Promise<KashierSessionResponse> {
  const baseUrl = getBaseUrl()
  const apiKey = getApiKey()
  const secretKey = getSecretKey()
  const merchantId = getMerchantId()

  const expireMinutes = params.expireMinutes || 30
  const expireAt = new Date(Date.now() + expireMinutes * 60 * 1000).toISOString()

  // Kashier strictly requires HTTPS for merchantRedirect
  let merchantRedirect = params.merchantRedirect
  if (merchantRedirect.startsWith('http://localhost') || merchantRedirect.startsWith('http://127.0.0.1')) {
    const fallbackBase =
      (process.env.KASHIER_WEBHOOK_URL?.startsWith('https://') ? process.env.KASHIER_WEBHOOK_URL : null) ||
      (process.env.NEXT_PUBLIC_APP_URL?.startsWith('https://') ? process.env.NEXT_PUBLIC_APP_URL : null) ||
      'https://bok-bok-sandy.vercel.app'
    merchantRedirect = merchantRedirect.replace(/^http:\/\/[^/]+/, fallbackBase.replace(/\/$/, ''))
  }

  // Determine serverWebhook URL
  const webhookUrl =
    params.serverWebhook ||
    (process.env.KASHIER_WEBHOOK_URL
      ? process.env.KASHIER_WEBHOOK_URL.includes('/api/payments/kashier/webhook')
        ? process.env.KASHIER_WEBHOOK_URL
        : `${process.env.KASHIER_WEBHOOK_URL.replace(/\/$/, '')}/api/payments/kashier/webhook`
      : null)

  const payload: Record<string, any> = {
    expireAt,
    maxFailureAttempts: 3,
    amount: String(params.amount),
    currency: (params.currency || 'EGP').toUpperCase(),
    order: params.order,
    merchantId,
    merchantRedirect,
    // Critical: When true, Kashier redirects to merchantRedirect on failure instead of trapping the user on their page
    failureRedirect: params.failureRedirect !== false,
    display: params.display === 'ar' ? 'ar' : 'en',
    type: 'one-time',
    allowedMethods: 'card,wallet,apple_pay,google_pay',
    customer: {
      reference: params.customer.reference || params.customer.email,
      email: params.customer.email,
      name: params.customer.name,
      ...(params.customer.phone ? { phone: params.customer.phone } : {}),
    },
  }

  if (webhookUrl && webhookUrl.startsWith('https://')) {
    payload.serverWebhook = webhookUrl
  }

  const response = await fetch(`${baseUrl}/v3/payment/sessions`, {
    method: 'POST',
    headers: {
      Authorization: secretKey,
      'api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    const errorText = await response.text()
    console.error('Kashier session creation failed:', response.status, errorText)
    throw new Error(`Kashier session error: ${response.status} - ${errorText}`)
  }

  const data = (await response.json()) as KashierSessionResponse

  if (!data.sessionUrl) {
    console.error('Kashier response missing sessionUrl:', data)
    throw new Error('Kashier did not return a session URL')
  }

  if (!data.sessionId) {
    data.sessionId =
      (data._id as string) ||
      data.sessionUrl.split('/').filter(Boolean).pop() ||
      undefined
  }

  return data
}

/**
 * Retrieve session details to verify payment status.
 */
export async function getPaymentSession(
  sessionId: string,
): Promise<KashierSessionDetails> {
  const baseUrl = getBaseUrl()
  const apiKey = process.env.KASHIER_API_KEY?.trim()
  const secretKey = process.env.KASHIER_SECRET_KEY?.trim()

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (apiKey) headers['api-key'] = apiKey
  if (secretKey) headers['Authorization'] = secretKey

  const response = await fetch(`${baseUrl}/v3/payment/sessions/${sessionId}`, {
    method: 'GET',
    headers,
  })

  if (!response.ok) {
    const errorText = await response.text()
    console.error(`Kashier query session failed (${sessionId}):`, response.status, errorText)
    throw new Error(`Kashier query error: ${response.status}`)
  }

  const raw = (await response.json()) as any
  const data = (raw?.response || raw?.data || raw) as KashierSessionDetails
  return data
}

export function isPaymentSuccessful(data: KashierSessionDetails | Record<string, any>): boolean {
  if (!data) return false

  const status = typeof data.status === 'string' ? data.status.toUpperCase() : ''
  const paymentStatus =
    typeof data.paymentStatus === 'string' ? data.paymentStatus.toUpperCase() : ''
  const responseCode = String(data.transactionResponseCode ?? data.responseCode ?? '').trim()

  const successStatuses = new Set(['PAID', 'SUCCESS', 'APPROVED', 'CAPTURED', 'COMPLETED', 'AUTHORIZED'])

  if (successStatuses.has(status) || successStatuses.has(paymentStatus) || data.hasSuccessfulAuthorization === true) {
    return true
  }

  if (responseCode === '00' && !isPaymentFailed(data)) {
    return true
  }

  return false
}

export function isPaymentFailed(data: KashierSessionDetails | Record<string, any>): boolean {
  if (!data) return false

  const status = typeof data.status === 'string' ? data.status.toUpperCase() : ''
  const paymentStatus =
    typeof data.paymentStatus === 'string' ? data.paymentStatus.toUpperCase() : ''

  return (
    status === 'FAILED' ||
    status === 'FAILURE' ||
    status === 'EXPIRED' ||
    status === 'ABANDONED' ||
    status === 'CANCELLED' ||
    status === 'CANCELED' ||
    paymentStatus === 'FAILED' ||
    paymentStatus === 'FAILURE' ||
    paymentStatus === 'DECLINED' ||
    paymentStatus === 'CANCELLED' ||
    paymentStatus === 'CANCELED'
  )
}

const GENERIC_FAILURE_MESSAGES = new Set([
  '',
  'FAILED',
  'FAILURE',
  'EXPIRED',
  'UNKNOWN',
  'TIMEOUT',
  'TIMED_OUT',
  'TIMED OUT',
  'SESSION_EXPIRED',
  'SESSION EXPIRED',
  'ORDER EXPIRED',
  'ORDER HAS EXPIRED',
  'ORDER_EXPIRED',
  'CANCELLED',
  'CANCELED',
  'ABANDONED',
])

export function isGenericFailureMessage(msg?: string | null): boolean {
  if (!msg) return true
  const norm = msg.trim().toUpperCase()
  return GENERIC_FAILURE_MESSAGES.has(norm)
}

export function normalizeLifecycleReason(msg?: string | null): string | null {
  if (!msg) return null
  const upper = msg.trim().toUpperCase()
  if (upper.includes('EXPIRE')) return 'EXPIRED'
  if (upper.includes('CANCEL')) return 'CANCELLED'
  if (upper.includes('ABANDON')) return 'ABANDONED'
  return null
}

export function resolveFailureReason(
  incomingReason?: string | null,
  existingReason?: string | null,
): string {
  const hasExisting = !isGenericFailureMessage(existingReason)
  const hasIncoming = !isGenericFailureMessage(incomingReason)

  if (hasExisting && !hasIncoming) {
    return existingReason!.trim()
  }
  if (hasIncoming) {
    return incomingReason!.trim()
  }

  const incomingLifecycle = normalizeLifecycleReason(incomingReason)
  const existingLifecycle = normalizeLifecycleReason(existingReason)

  if (incomingLifecycle) return incomingLifecycle
  if (existingLifecycle) return existingLifecycle

  return (incomingReason || existingReason || 'FAILED').trim().toUpperCase()
}

// ---------------------------------------------------------------------------
// Kashier Recurring / Tokenization APIs (per developers.kashier.io/docs/accept-payments/recurring)
// ---------------------------------------------------------------------------

export interface CreateSubscriptionSessionParams {
  order: string // "SUB-..."
  amount: number // e.g. 399 or 1 (card verification)
  currency?: string // default 'EGP'
  merchantRedirect: string
  serverWebhook?: string
  customer: KashierCustomer // customer.reference is REQUIRED for tokenization
  display?: 'en' | 'ar'
  description?: string
  expireMinutes?: number
  manualCapture?: boolean // true for EGP 1 authorize-only card verification hold
  metaData?: Record<string, unknown>
}

export interface ChargeSavedCardParams {
  orderRef: string
  amount: number
  currency?: string // default 'EGP'
  cardToken: string
  agreementId?: string
  customerReference: string
  serverWebhook?: string
  merchantRedirect?: string
}

export interface ChargeSavedCardResponse {
  success: boolean
  status: string
  transactionId?: string
  orderId?: string
  failureReason?: string
  raw: Record<string, any>
}

export interface KashierSavedTokenItem {
  cardHolderName?: string
  token: string
  agreementId?: string
  customerReference?: string
  agreementType?: string
  agreementExpiry?: string
  cardNumber?: string
}

/**
 * Generates Kashier HMAC-SHA256 order hash using Payment API Key.
 * When tokenization (`saveCard`, `cardToken`, `agreement`) is present, Kashier requires
 * appending `.{customerReference}` to the path string.
 */
export function generateKashierOrderHash(params: {
  order: string
  amount: number | string
  currency?: string
  customerReference?: string
}): string {
  const mid = getMerchantId()
  const apiKey = getApiKey()
  const currency = (params.currency || 'EGP').toUpperCase()
  const amountStr = String(params.amount)
  const basePath = `/?payment=${mid}.${params.order}.${amountStr}.${currency}`
  const path = params.customerReference ? `${basePath}.${params.customerReference}` : basePath
  return crypto.createHmac('sha256', apiKey).update(path).digest('hex')
}

/**
 * Verifies Kashier webhook HMAC-SHA256 signature (`x-kashier-signature` header).
 * Uses constant-time comparison to prevent timing attacks.
 */
export function verifyKashierWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
): { valid: boolean; reason?: string } {
  if (!signatureHeader) {
    return { valid: false, reason: 'missing_signature' }
  }
  const apiKey = process.env.KASHIER_API_KEY?.trim()
  if (!apiKey) {
    return { valid: false, reason: 'missing_api_key' }
  }

  const provided = signatureHeader.trim().toLowerCase()
  const expected = crypto.createHmac('sha256', apiKey).update(rawBody, 'utf8').digest('hex').toLowerCase()

  try {
    const bufA = Buffer.from(provided, 'utf8')
    const bufB = Buffer.from(expected, 'utf8')
    if (bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB)) {
      return { valid: true }
    }
  } catch {
    // fall through
  }

  // Fallback: Kashier also supports signing via payload.data.signatureKeys (sorted key=val query string)
  try {
    const parsed = JSON.parse(rawBody)
    const dataObj = parsed?.data || parsed
    const sigKeys: unknown = dataObj?.signatureKeys
    if (Array.isArray(sigKeys) && sigKeys.length > 0) {
      const sortedKeys = [...sigKeys].map(String).sort()
      const query = sortedKeys
        .map((k) => `${k}=${dataObj[k] ?? ''}`)
        .join('&')
      const expectedQuerySig = crypto
        .createHmac('sha256', apiKey)
        .update(query, 'utf8')
        .digest('hex')
        .toLowerCase()
      const bufA = Buffer.from(provided, 'utf8')
      const bufB = Buffer.from(expectedQuerySig, 'utf8')
      if (bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB)) {
        return { valid: true }
      }
    }
  } catch {
    // ignore JSON parse errors
  }

  return { valid: false, reason: 'signature_mismatch' }
}

function resolveHttpsRedirect(url: string): string {
  if (url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1')) {
    const fallbackBase =
      (process.env.KASHIER_WEBHOOK_URL?.startsWith('https://') ? process.env.KASHIER_WEBHOOK_URL : null) ||
      (process.env.NEXT_PUBLIC_APP_URL?.startsWith('https://') ? process.env.NEXT_PUBLIC_APP_URL : null) ||
      'https://bok-bok-sandy.vercel.app'
    return url.replace(/^http:\/\/[^/]+/, fallbackBase.replace(/\/$/, ''))
  }
  return url
}

function resolveDefaultWebhookUrl(override?: string): string | null {
  if (override && override.startsWith('https://')) return override
  const envUrl = process.env.KASHIER_WEBHOOK_URL
  if (!envUrl) return null
  const full = envUrl.includes('/api/payments/kashier/webhook')
    ? envUrl
    : `${envUrl.replace(/\/$/, '')}/api/payments/kashier/webhook`
  return full.startsWith('https://') ? full : null
}

/**
 * Phase 1 (CIT): Save Token API — creates a Kashier Payment Session V3 with
 * `saveCard: "forced"`, `interactionSource: "RECURRING"`, and a monthly `agreement`.
 * Card token (`cardDataToken`) and `agreementId` arrive on the serverWebhook once paid.
 */
export async function createSubscriptionSession(
  params: CreateSubscriptionSessionParams,
): Promise<KashierSessionResponse> {
  const baseUrl = getBaseUrl()
  const apiKey = getApiKey()
  const secretKey = getSecretKey()
  const merchantId = getMerchantId()

  const expireMinutes = params.expireMinutes || 30
  const expireAt = new Date(Date.now() + expireMinutes * 60 * 1000).toISOString()

  // Agreement expiry: 5 years out (YYYY-MM-DD)
  const agreementExpiry = new Date(Date.now() + 5 * 365 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)

  const merchantRedirect = resolveHttpsRedirect(params.merchantRedirect)
  const webhookUrl = resolveDefaultWebhookUrl(params.serverWebhook)

  const payload: Record<string, any> = {
    expireAt,
    // Keep maxFailureAttempts = 1 for recurring agreements:
    // Retrying on the same MPGS order generates a new agreement UUID and triggers
    // "The agreement Id specified for a subsequent transaction must match the agreement Id of the order".
    maxFailureAttempts: 1,
    paymentType: 'credit',
    amount: String(params.amount),
    currency: (params.currency || 'EGP').toUpperCase(),
    order: params.order,
    merchantId,
    merchantRedirect,
    failureRedirect: true,
    display: params.display === 'ar' ? 'ar' : 'en',
    type: 'one-time',
    allowedMethods: 'card',
    defaultMethod: 'card',
    manualCapture: Boolean(params.manualCapture),
    brandColor: '#142D4E',
    iframeBackgroundColor: '#FFFFFF',
    saveCard: 'forced',
    retrieveSavedCard: false,
    interactionSource: 'RECURRING',
    // Disable 3DS split-step on Save Token sessions unless explicitly enabled via env:
    // Kashier's 3DS auth step + PAY step can generate two different MPGS agreement UUIDs on the same order.
    enable3DS: process.env.KASHIER_RECURRING_3DS === 'true',
    description: params.description || 'BokBok Pro Monthly Subscription',
    customer: {
      reference: params.customer.reference,
      email: params.customer.email,
      name: params.customer.name,
      ...(params.customer.phone ? { phone: params.customer.phone } : {}),
    },
    agreement: {
      type: 'RECURRING',
      amountVariability: 'VARIABLE',
      paymentFrequency: 'MONTHLY',
      expiryDate: agreementExpiry,
      minimumDaysBetweenPayments: 20,
      maximumAmountPerPayment: 5000,
      numberOfPayments: 120,
    },
    ...(params.metaData ? { metaData: params.metaData } : {}),
  }

  if (webhookUrl) {
    payload.serverWebhook = webhookUrl
  }

  const response = await fetch(`${baseUrl}/v3/payment/sessions`, {
    method: 'POST',
    headers: {
      Authorization: secretKey,
      'api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    const errorText = await response.text()
    console.error('Kashier subscription session creation failed:', response.status, errorText)
    throw new Error(`Kashier subscription session error: ${response.status} - ${errorText}`)
  }

  const data = (await response.json()) as KashierSessionResponse

  if (!data.sessionUrl) {
    console.error('Kashier subscription response missing sessionUrl:', data)
    throw new Error('Kashier did not return a session URL')
  }

  if (!data.sessionId) {
    data.sessionId =
      (data._id as string) ||
      data.sessionUrl.split('/').filter(Boolean).pop()?.split('?')[0] ||
      undefined
  }

  return data
}

/**
 * Retrieve completed payment details for a session (including `sourceOfFunds.cardDataToken`
 * and `sourceOfFunds.agreement.id` for recurring subscriptions).
 */
export async function getPaymentSessionPayment(
  sessionId: string,
): Promise<Record<string, any> | null> {
  if (!sessionId) return null
  const baseUrl = getBaseUrl()
  const apiKey = process.env.KASHIER_API_KEY?.trim()
  const secretKey = process.env.KASHIER_SECRET_KEY?.trim()

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (apiKey) headers['api-key'] = apiKey
  if (secretKey) headers['Authorization'] = secretKey

  const response = await fetch(`${baseUrl}/v3/payment/sessions/${encodeURIComponent(sessionId)}/payment`, {
    method: 'GET',
    headers,
  })

  if (!response.ok) {
    return null
  }

  const raw = (await response.json()) as any
  return raw?.data || raw?.response || raw || null
}

/**
 * Phase 2 (MIT): Pay with Token API — charges a vaulted card for a recurring cycle
 * using `interactionSource: "CONTAUTH"` and `Kashier-Hash` (including customerReference).
 */
export async function chargeSavedCard(
  params: ChargeSavedCardParams,
): Promise<ChargeSavedCardResponse> {
  const fepBaseUrl = getFepBaseUrl()
  const merchantId = getMerchantId()
  const currency = (params.currency || 'EGP').toUpperCase()
  const hash = generateKashierOrderHash({
    order: params.orderRef,
    amount: params.amount,
    currency,
    customerReference: params.customerReference,
  })

  const webhookUrl = resolveDefaultWebhookUrl(params.serverWebhook)
  const merchantRedirect = params.merchantRedirect
    ? resolveHttpsRedirect(params.merchantRedirect)
    : webhookUrl || 'https://bok-bok-sandy.vercel.app/dashboard/billing'

  const cardObj: Record<string, any> = {
    enable3DS: false,
    cardToken: params.cardToken,
  }
  if (params.agreementId) {
    cardObj.agreement = { id: params.agreementId }
  }

  const payload: Record<string, any> = {
    apiOperation: 'PAY',
    paymentMethod: {
      type: 'CARD',
      card: cardObj,
    },
    order: {
      reference: params.orderRef,
      amount: params.amount,
      currency,
    },
    shipping: {
      address: {
        city: null,
        company: null,
        country: null,
        postcodeZip: null,
        source: null,
        stateProvince: null,
        stateProvinceCode: null,
        street: null,
        street2: null,
        sameAsBilling: true,
      },
      method: '',
      origin: { postcodeZip: '' },
    },
    billing: {
      address: {
        city: null,
        company: null,
        country: null,
        postcodeZip: null,
        source: null,
        stateProvince: null,
        stateProvinceCode: null,
        street: null,
        street2: null,
      },
    },
    interactionSource: 'CONTAUTH',
    reconciliation: {
      webhookUrl: webhookUrl || merchantRedirect,
      merchantRedirect,
    },
    merchantId,
    customer: {
      reference: params.customerReference,
    },
  }

  const response = await fetch(`${fepBaseUrl}/v3/orders`, {
    method: 'POST',
    headers: {
      'kashier-hash': hash,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  const rawText = await response.text()
  let raw: Record<string, any> = {}
  try {
    raw = JSON.parse(rawText)
  } catch {
    raw = { rawText }
  }

  const inner = raw?.response || raw?.data || raw
  const success = response.ok && isPaymentSuccessful(inner)
  const status = String(inner?.status || inner?.paymentStatus || (success ? 'SUCCESS' : 'FAILED'))
  const transactionId =
    inner?.transactionId || inner?.kashierTxId || raw?.transactionId || undefined
  const orderId = inner?.orderId || raw?.orderId || undefined
  const failureReason = success
    ? undefined
    : String(
        inner?.failureReason ||
          inner?.declinedReason ||
          inner?.messages?.en ||
          raw?.message ||
          raw?.error ||
          status ||
          `HTTP_${response.status}`,
      )

  return {
    success,
    status,
    transactionId,
    orderId,
    failureReason,
    raw,
  }
}

/**
 * List vaulted tokens from Kashier (useful fallback to retrieve `agreementId`/`token`
 * for a given `customerReference`).
 */
export async function listSavedTokens(limit = 50): Promise<KashierSavedTokenItem[]> {
  const baseUrl = getBaseUrl()
  const secretKey = getSecretKey()

  const response = await fetch(
    `${baseUrl}/v3/payment/tokenization/tokens?sortType=-1&page=1&limit=${limit}`,
    {
      method: 'GET',
      headers: {
        Authorization: secretKey,
      },
    },
  )

  if (!response.ok) {
    const errorText = await response.text()
    console.warn('Kashier listSavedTokens failed:', response.status, errorText)
    return []
  }

  const json = (await response.json()) as any
  return Array.isArray(json?.data) ? json.data : []
}

/**
 * Delete a vaulted card token from Kashier when a subscription expires.
 */
export async function deleteSavedToken(token: string): Promise<boolean> {
  if (!token) return false
  const baseUrl = getBaseUrl()
  const secretKey = getSecretKey()

  try {
    const response = await fetch(
      `${baseUrl}/v3/payment/tokenization/tokens/${encodeURIComponent(token)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: secretKey,
        },
      },
    )
    return response.ok
  } catch (err) {
    console.warn('Kashier deleteSavedToken error:', err)
    return false
  }
}

/**
 * Void / release a Kashier order (used to immediately cancel EGP 1 card-verification holds).
 * Per developers.kashier.io/docs/accept-payments/void: PUT /v3/orders/:orderId with apiOperation: "VOID".
 */
export async function voidKashierOrder(params: {
  orderId: string
  amount?: number
  targetTransactionId?: string
}): Promise<{ ok: boolean; raw?: Record<string, any> }> {
  if (!params.orderId) return { ok: false }
  const fepBaseUrl = getFepBaseUrl()
  const secretKey = getSecretKey()

  const body: Record<string, any> = {
    apiOperation: 'VOID',
  }
  if (params.targetTransactionId || typeof params.amount === 'number') {
    body.transaction = {
      ...(typeof params.amount === 'number' ? { amount: params.amount } : {}),
      ...(params.targetTransactionId ? { targetTransactionId: params.targetTransactionId } : {}),
    }
  }

  try {
    const response = await fetch(
      `${fepBaseUrl}/v3/orders/${encodeURIComponent(params.orderId)}`,
      {
        method: 'PUT',
        headers: {
          Authorization: secretKey,
          accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
    )
    const raw = (await response.json().catch(() => ({}))) as Record<string, any>
    const ok =
      response.ok &&
      (String(raw?.status || '').toUpperCase() === 'SUCCESS' ||
        String(raw?.response?.result || '').toUpperCase() === 'SUCCESS')
    return { ok, raw }
  } catch (err) {
    console.warn('Kashier voidKashierOrder error:', err)
    return { ok: false }
  }
}
