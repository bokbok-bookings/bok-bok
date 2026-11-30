/**
 * Per-Service Dual Commission Engine, 30-Day Referral Attribution & Net Profit Math.
 *
 * Pure TypeScript module (zero Next.js / MongoDB runtime imports) so it can be
 * executed directly in unit tests as well as server routes and client UIs.
 */

export const DEFAULT_EXPERT_REFERRAL_PERCENT = 0
export const DEFAULT_PLATFORM_PERCENT = 10
export const ATTRIBUTION_WINDOW_DAYS = 30
export const ATTRIBUTION_WINDOW_MS = ATTRIBUTION_WINDOW_DAYS * 24 * 60 * 60 * 1000
export const ATTRIBUTION_COOKIE_NAME = 'bok_refs'
export const ATTRIBUTION_COOKIE_MAX_AGE_SECONDS = ATTRIBUTION_WINDOW_DAYS * 24 * 60 * 60

export type AcquisitionSource = 'expert_referral' | 'platform'

export interface ServiceCommissionRates {
  /** Commission % charged when client arrives via expert's ?ref= link within 30 days (default 0) */
  expertReferralPercent: number
  /** Commission % charged when client discovers service via Bok Bok marketplace (default 10) */
  platformPercent: number
  updatedAt?: Date | string
  updatedBy?: string
}

export interface BookingCommissionSnapshot {
  acquisitionSource: AcquisitionSource
  appliedPercent: number
  expertReferralPercent: number
  platformPercent: number
  grossAmount: number
  platformFeeAmount: number
  expertNetAmount: number
  currency: string
  grossAmountEGP: number
  platformFeeAmountEGP: number
  expertNetAmountEGP: number
  /** How much commission the expert saved vs the marketplace rate on this booking (in EGP) */
  referralSavedEGP: number
  referralCode?: string
  attributedAt?: Date | string
  snapshotAt: Date | string
}

/**
 * Compact per-expert attribution cookie entry:
 * - src: 'e' = expert referral link (?ref=...), 'p' = organic platform discovery
 * - ts:  epoch ms when recorded/refreshed
 */
export interface AttributionEntry {
  src: 'e' | 'p'
  ts: number
}

export type AttributionMap = Record<string, AttributionEntry>

export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0
  return Math.round(val * 100) / 100
}

export function clampPercent(val: unknown, fallback: number): number {
  const num = Number(val)
  if (!Number.isFinite(num)) return fallback
  const clamped = Math.min(100, Math.max(0, num))
  return Math.round(clamped * 100) / 100
}

export function isValidCommissionPercent(val: unknown): boolean {
  if (val === '' || val === null || val === undefined || typeof val === 'boolean') return false
  const num = Number(val)
  return Number.isFinite(num) && num >= 0 && num <= 100
}

/**
 * Returns clean, normalized per-service commission percentages.
 * Falls back to 0% (expert referral) and 10% (platform marketplace).
 */
export function normalizeCommissionRates(
  raw?: Partial<ServiceCommissionRates> | null,
): ServiceCommissionRates {
  return {
    expertReferralPercent: clampPercent(
      raw?.expertReferralPercent,
      DEFAULT_EXPERT_REFERRAL_PERCENT,
    ),
    platformPercent: clampPercent(raw?.platformPercent, DEFAULT_PLATFORM_PERCENT),
    ...(raw?.updatedAt ? { updatedAt: raw.updatedAt } : {}),
    ...(raw?.updatedBy ? { updatedBy: raw.updatedBy } : {}),
  }
}

export function normalizeReferralKey(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return ''
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 80)
}

/**
 * Parses the compact `bok_refs` cookie value and prunes expired (>30d) entries.
 */
export function parseAttributionCookie(
  rawCookieValue?: string | null,
  nowMs: number = Date.now(),
): AttributionMap {
  if (!rawCookieValue || typeof rawCookieValue !== 'string') return {}
  let decoded = rawCookieValue
  try {
    decoded = decodeURIComponent(rawCookieValue)
  } catch {
    // use raw string
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(decoded)
  } catch {
    return {}
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}

  const clean: AttributionMap = {}
  for (const [rawKey, rawVal] of Object.entries(parsed as Record<string, any>)) {
    const key = normalizeReferralKey(rawKey)
    if (!key || !rawVal || typeof rawVal !== 'object') continue
    const src = rawVal.src === 'e' ? 'e' : rawVal.src === 'p' ? 'p' : null
    const ts = Number(rawVal.ts)
    if (!src || !Number.isFinite(ts) || ts <= 0) continue
    if (nowMs - ts > ATTRIBUTION_WINDOW_MS) continue
    clean[key] = { src, ts }
  }
  return clean
}

/**
 * Serializes the attribution map (keeping at most the 25 most recent experts so cookie stays tiny).
 */
export function serializeAttributionCookie(
  map: AttributionMap,
  nowMs: number = Date.now(),
): string {
  const validEntries = Object.entries(map)
    .filter(([, v]) => v && (v.src === 'e' || v.src === 'p') && nowMs - v.ts <= ATTRIBUTION_WINDOW_MS)
    .sort((a, b) => b[1].ts - a[1].ts)
    .slice(0, 25)

  const compact: AttributionMap = {}
  for (const [k, v] of validEntries) {
    compact[k] = { src: v.src, ts: Math.floor(v.ts) }
  }
  return JSON.stringify(compact)
}

/**
 * Records a touch in the attribution map respecting the 30-day first-touch anti-gaming rule:
 * - Touch `'e'` (client clicked `?ref=<expert>`):
 *   - If an active `'p'` (organic marketplace) entry already exists for this expert within 30 days,
 *     DO NOT overwrite it (prevents re-tagging marketplace leads).
 *   - Otherwise set/refresh `'e'` with `nowMs` (30-day window).
 * - Touch `'p'` (client viewed expert/service organically without `?ref=`):
 *   - If any active entry (`'e'` or `'p'`) already exists for this expert, keep it untouched!
 *   - Otherwise record `'p'` with `nowMs` as first-touch.
 */
export function recordAttributionTouch(
  currentMap: AttributionMap,
  expertKeys: Array<string | undefined | null>,
  touchSource: 'e' | 'p',
  nowMs: number = Date.now(),
): { map: AttributionMap; changed: boolean } {
  const next: AttributionMap = { ...currentMap }
  const keys = Array.from(
    new Set(expertKeys.map((k) => normalizeReferralKey(k)).filter(Boolean)),
  )
  if (keys.length === 0) return { map: next, changed: false }

  // Check if any alias for this expert already has an active entry
  let existingEntry: AttributionEntry | null = null
  for (const k of keys) {
    const candidate = next[k]
    if (candidate && nowMs - candidate.ts <= ATTRIBUTION_WINDOW_MS) {
      existingEntry = candidate
      break
    }
  }

  let changed = false

  if (touchSource === 'e') {
    // Cannot override an active organic marketplace first-touch
    if (existingEntry?.src === 'p') {
      return { map: next, changed: false }
    }
    for (const k of keys) {
      if (!next[k] || next[k].src !== 'e' || Math.abs(next[k].ts - nowMs) > 60_000) {
        next[k] = { src: 'e', ts: nowMs }
        changed = true
      }
    }
  } else {
    // Organic platform touch: only record if there is NO active entry at all
    if (existingEntry) {
      return { map: next, changed: false }
    }
    for (const k of keys) {
      next[k] = { src: 'p', ts: nowMs }
      changed = true
    }
  }

  return { map: next, changed }
}

/**
 * Resolves the authoritative acquisition source for a booking from the server cookie map.
 */
export function resolveBookingAttribution(params: {
  cookieMap: AttributionMap
  expertSlug?: string | null
  expertId?: string | null
  nowMs?: number
}): {
  acquisitionSource: AcquisitionSource
  referralCode?: string
  attributedAt?: string
} {
  const nowMs = params.nowMs ?? Date.now()
  const candidateKeys = [
    normalizeReferralKey(params.expertSlug),
    normalizeReferralKey(params.expertId),
  ].filter(Boolean)

  // Check if any alias has an active 'p' lock first, or an active 'e' referral
  for (const key of candidateKeys) {
    const entry = params.cookieMap[key]
    if (entry && nowMs - entry.ts <= ATTRIBUTION_WINDOW_MS) {
      if (entry.src === 'e') {
        return {
          acquisitionSource: 'expert_referral',
          referralCode: key,
          attributedAt: new Date(entry.ts).toISOString(),
        }
      }
      if (entry.src === 'p') {
        return { acquisitionSource: 'platform' }
      }
    }
  }

  return { acquisitionSource: 'platform' }
}

/**
 * Builds the immutable commission snapshot stored on BookingDoc at creation time.
 */
export function createBookingCommissionSnapshot(params: {
  serviceRates?: Partial<ServiceCommissionRates> | null
  acquisitionSource: AcquisitionSource
  grossAmount: number
  currency?: string
  grossAmountEGP?: number
  referralCode?: string
  attributedAt?: Date | string
  now?: Date
}): BookingCommissionSnapshot {
  const rates = normalizeCommissionRates(params.serviceRates)
  const appliedPercent =
    params.acquisitionSource === 'expert_referral'
      ? rates.expertReferralPercent
      : rates.platformPercent

  const grossAmount = Math.max(0, roundMoney(Number(params.grossAmount) || 0))
  const currency = (params.currency || 'EGP').toUpperCase()
  const platformFeeAmount = roundMoney((grossAmount * appliedPercent) / 100)
  const expertNetAmount = roundMoney(Math.max(0, grossAmount - platformFeeAmount))

  const grossAmountEGP =
    params.grossAmountEGP !== undefined && Number.isFinite(Number(params.grossAmountEGP))
      ? Math.max(0, roundMoney(Number(params.grossAmountEGP)))
      : grossAmount

  const platformFeeAmountEGP = roundMoney((grossAmountEGP * appliedPercent) / 100)
  const expertNetAmountEGP = roundMoney(Math.max(0, grossAmountEGP - platformFeeAmountEGP))

  const hypotheticalMarketplaceFeeEGP = roundMoney(
    (grossAmountEGP * rates.platformPercent) / 100,
  )
  const referralSavedEGP =
    params.acquisitionSource === 'expert_referral'
      ? roundMoney(Math.max(0, hypotheticalMarketplaceFeeEGP - platformFeeAmountEGP))
      : 0

  const snapshotDate = (params.now || new Date()).toISOString()

  return {
    acquisitionSource: params.acquisitionSource,
    appliedPercent,
    expertReferralPercent: rates.expertReferralPercent,
    platformPercent: rates.platformPercent,
    grossAmount,
    platformFeeAmount,
    expertNetAmount,
    currency,
    grossAmountEGP,
    platformFeeAmountEGP,
    expertNetAmountEGP,
    referralSavedEGP,
    ...(params.referralCode ? { referralCode: params.referralCode } : {}),
    ...(params.attributedAt ? { attributedAt: params.attributedAt } : {}),
    snapshotAt: snapshotDate,
  }
}

/**
 * Computes realized (refund-adjusted) sales, Bok Bok net profit, and expert net profit in EGP
 * for any booking (including legacy bookings that predate `booking.commission`).
 */
export function computeRealizedBookingFinancials(params: {
  booking: {
    status?: string
    paymentStatus?: string
    amount?: number
    currency?: string
    chargedAmountEGP?: number
    exchangeRate?: number
    acquisitionSource?: AcquisitionSource
    commission?: Partial<BookingCommissionSnapshot> | null
    cancellation?: {
      refundPercentage?: number
      refundAmount?: number
      refundStatus?: string
    } | null
  }
  fallbackServiceRates?: Partial<ServiceCommissionRates> | null
}): {
  isRealizedPaid: boolean
  isPendingPipeline: boolean
  isRefundedOrPartiallyRefunded: boolean
  acquisitionSource: AcquisitionSource
  appliedPercent: number
  originalGrossEGP: number
  refundedAmountEGP: number
  retainedGrossSalesEGP: number
  bokBokNetProfitEGP: number
  expertNetProfitEGP: number
  referralSavedEGP: number
} {
  const b = params.booking
  const status = String(b.status || '')
  const paymentStatus = String(b.paymentStatus || '')

  // Determine gross EGP before refunds
  let originalGrossEGP = 0
  if (typeof b.commission?.grossAmountEGP === 'number') {
    originalGrossEGP = b.commission.grossAmountEGP
  } else if (typeof b.chargedAmountEGP === 'number' && b.chargedAmountEGP > 0) {
    originalGrossEGP = b.chargedAmountEGP
  } else if (typeof b.amount === 'number' && b.amount > 0) {
    const rate =
      b.currency && b.currency.toUpperCase() !== 'EGP' && typeof b.exchangeRate === 'number' && b.exchangeRate > 0
        ? b.exchangeRate
        : 1
    originalGrossEGP = roundMoney(b.amount * rate)
  }

  const acquisitionSource: AcquisitionSource =
    b.commission?.acquisitionSource === 'expert_referral' || b.acquisitionSource === 'expert_referral'
      ? 'expert_referral'
      : 'platform'

  const fallbackRates = normalizeCommissionRates(params.fallbackServiceRates)
  const appliedPercent =
    typeof b.commission?.appliedPercent === 'number'
      ? b.commission.appliedPercent
      : acquisitionSource === 'expert_referral'
        ? fallbackRates.expertReferralPercent
        : fallbackRates.platformPercent

  const platformPercent =
    typeof b.commission?.platformPercent === 'number'
      ? b.commission.platformPercent
      : fallbackRates.platformPercent

  const isPendingPipeline =
    ['pending', 'awaiting_payment', 'awaiting_verification'].includes(status) &&
    paymentStatus !== 'verified'

  // Was this booking actually paid/verified?
  const wasPaid =
    (paymentStatus === 'verified' || status === 'confirmed') && originalGrossEGP > 0

  if (!wasPaid) {
    return {
      isRealizedPaid: false,
      isPendingPipeline: isPendingPipeline && originalGrossEGP > 0,
      isRefundedOrPartiallyRefunded: false,
      acquisitionSource,
      appliedPercent,
      originalGrossEGP,
      refundedAmountEGP: 0,
      retainedGrossSalesEGP: 0,
      bokBokNetProfitEGP: 0,
      expertNetProfitEGP: 0,
      referralSavedEGP: 0,
    }
  }

  // Refund adjustment: if cancelled with a refundPercentage (e.g., 100%, 50%, 0%)
  let refundPct = 0
  if (status === 'cancelled') {
    if (b.cancellation && typeof b.cancellation.refundPercentage === 'number') {
      refundPct = Math.min(100, Math.max(0, b.cancellation.refundPercentage))
    } else {
      // Legacy admin-cancelled booking without structured cancellation record -> treat as 100% refunded
      refundPct = 100
    }
  }

  const retainedRatio = (100 - refundPct) / 100
  const retainedGrossSalesEGP = roundMoney(originalGrossEGP * retainedRatio)
  const refundedAmountEGP = roundMoney(originalGrossEGP - retainedGrossSalesEGP)
  const bokBokNetProfitEGP = roundMoney((retainedGrossSalesEGP * appliedPercent) / 100)
  const expertNetProfitEGP = roundMoney(Math.max(0, retainedGrossSalesEGP - bokBokNetProfitEGP))

  const hypotheticalMarketplaceFeeEGP = roundMoney(
    (retainedGrossSalesEGP * platformPercent) / 100,
  )
  const referralSavedEGP =
    acquisitionSource === 'expert_referral'
      ? roundMoney(Math.max(0, hypotheticalMarketplaceFeeEGP - bokBokNetProfitEGP))
      : 0

  return {
    isRealizedPaid: retainedGrossSalesEGP > 0,
    isPendingPipeline: false,
    isRefundedOrPartiallyRefunded: refundPct > 0,
    acquisitionSource,
    appliedPercent,
    originalGrossEGP,
    refundedAmountEGP,
    retainedGrossSalesEGP,
    bokBokNetProfitEGP,
    expertNetProfitEGP,
    referralSavedEGP,
  }
}

/**
 * Extracts and parses `bok_refs` directly from a standard HTTP `Cookie` request header.
 */
export function readAttributionMapFromCookieHeader(
  cookieHeader?: string | null,
  nowMs: number = Date.now(),
): AttributionMap {
  if (!cookieHeader || typeof cookieHeader !== 'string') return {}
  const parts = cookieHeader.split(';')
  for (const part of parts) {
    const eqIdx = part.indexOf('=')
    if (eqIdx === -1) continue
    const name = part.slice(0, eqIdx).trim()
    if (name === ATTRIBUTION_COOKIE_NAME) {
      const rawVal = part.slice(eqIdx + 1).trim()
      return parseAttributionCookie(rawVal, nowMs)
    }
  }
  return {}
}

/**
 * Builds an expert's shareable URL with `?ref=<expertRef>` for 30-day attribution.
 */
export function buildExpertReferralUrl(params: {
  origin: string
  path: string
  expertSlugOrId?: string | null
}): string {
  const cleanOrigin = params.origin.replace(/\/$/, '')
  const cleanPath = params.path.startsWith('/') ? params.path : `/${params.path}`
  const ref = normalizeReferralKey(params.expertSlugOrId)
  if (!ref) return `${cleanOrigin}${cleanPath}`
  const sep = cleanPath.includes('?') ? '&' : '?'
  return `${cleanOrigin}${cleanPath}${sep}ref=${encodeURIComponent(ref)}`
}
