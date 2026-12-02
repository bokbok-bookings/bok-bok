import 'server-only'
import {
  getSubscriptionsCollection,
  getSubscriptionInvoicesCollection,
  getUsersCollection,
  getExpertsCollection,
  type SubscriptionPaymentMethod,
} from '@/lib/db'
import {
  isPaymentSuccessful,
  getPaymentSession,
  getPaymentSessionPayment,
  listSavedTokens,
  voidKashierOrder,
  resolveFailureReason,
} from '@/lib/kashier'
import { encryptCardToken } from '@/lib/subscriptions/crypto'
import { nextPeriodEnd, PRO_PRICE_EGP } from '@/lib/subscriptions/entitlements'
import { logSubscriptionEvent } from '@/lib/subscriptions/server'
import { sendSubscriptionEmail } from '@/lib/subscriptions/emails'

interface ExtractedCardInfo {
  cardToken?: string
  agreementId?: string
  maskedCard?: string
  brand?: string
  expiryMonth?: string
  expiryYear?: string
}

function extractCardInfo(sources: Array<Record<string, any> | null | undefined>): ExtractedCardInfo {
  const out: ExtractedCardInfo = {}
  for (const src of sources) {
    if (!src || typeof src !== 'object') continue
    const sof = src.sourceOfFunds || {}
    const card = src.card || src.cardInfo || src.paymentMethod?.card || {}
    const agreement = sof.agreement || src.agreement || card.agreement || {}

    if (!out.cardToken) {
      out.cardToken =
        sof.cardDataToken ||
        src.cardDataToken ||
        src.cardToken ||
        card.cardToken ||
        card.token ||
        src.token ||
        undefined
    }
    if (!out.agreementId) {
      out.agreementId =
        agreement.id ||
        agreement._id ||
        sof.agreementId ||
        src.agreementId ||
        card.agreementId ||
        undefined
    }
    if (!out.maskedCard) {
      out.maskedCard =
        sof.maskedCard ||
        src.maskedCard ||
        src.cardNumber ||
        card.maskedCard ||
        card.cardNumber ||
        card.number ||
        undefined
    }
    if (!out.brand) {
      out.brand =
        sof.cardBrand ||
        src.cardBrand ||
        src.brand ||
        card.brand ||
        card.scheme ||
        undefined
    }
    if (!out.expiryMonth) {
      out.expiryMonth = sof.expiryMonth || src.expiryMonth || card.expiryMonth || card.expMonth || undefined
    }
    if (!out.expiryYear) {
      out.expiryYear = sof.expiryYear || src.expiryYear || card.expiryYear || card.expYear || undefined
    }
  }
  return out
}

async function resolveExpertContact(expertId: any, userId: any) {
  const [expertsCol, usersCol] = await Promise.all([getExpertsCollection(), getUsersCollection()])
  const [expert, user] = await Promise.all([
    expertsCol.findOne({ _id: expertId }, { projection: { name: 1 } }),
    usersCol.findOne({ _id: userId }, { projection: { email: 1, displayName: 1 } }),
  ])
  return {
    email: user?.email || '',
    name: expert?.name || user?.displayName || 'Expert',
  }
}

/**
 * Confirms a paid subscription invoice (initial checkout, card update, or renewal).
 * Completely idempotent — safe to call from both webhook and browser return URL.
 */
export async function confirmSubscriptionPayment(params: {
  orderRef?: string | null
  sessionId?: string | null
  transactionId?: string | null
  eventData?: Record<string, any> | null
  queriedSession?: Record<string, any> | null
  processedAt?: Date
  actor?: 'webhook' | 'expert'
}): Promise<{ ok: boolean; alreadyProcessed?: boolean; reason?: string }> {
  const invoicesCol = await getSubscriptionInvoicesCollection()
  const subsCol = await getSubscriptionsCollection()

  let invoice = params.orderRef
    ? await invoicesCol.findOne({ reference: params.orderRef })
    : null
  if (!invoice && params.sessionId) {
    invoice = await invoicesCol.findOne({ kashierSessionId: params.sessionId })
  }
  if (!invoice) {
    return { ok: false, reason: 'invoice_not_found' }
  }

  const sub = await subsCol.findOne({ _id: invoice.subscriptionId })
  if (!sub) {
    return { ok: false, reason: 'subscription_not_found' }
  }

  const now = params.processedAt || new Date()
  const customerReference = sub.expertId.toString()

  // Extract card token + agreementId from webhook/session payload
  let sessionPaymentDetails: Record<string, any> | null = null
  const lookupSessionId = params.sessionId || invoice.kashierSessionId
  const initialCardInfo = extractCardInfo([params.eventData, params.queriedSession])

  // Fetch `/v3/payment/sessions/{id}/payment` to reliably get `sourceOfFunds.agreement.id` & `cardDataToken`
  if ((!initialCardInfo.cardToken || !initialCardInfo.agreementId) && lookupSessionId) {
    try {
      sessionPaymentDetails = await getPaymentSessionPayment(lookupSessionId)
    } catch (err) {
      console.warn('[Subscription Webhook] getPaymentSessionPayment fallback error:', err)
    }
  }

  const cardInfo = extractCardInfo([sessionPaymentDetails, params.eventData, params.queriedSession])

  // Secondary fallback: query Kashier's List Tokens endpoint by customerReference if still missing
  if ((!cardInfo.cardToken || !cardInfo.agreementId) && (invoice.kind === 'initial' || invoice.kind === 'card_update')) {
    try {
      const tokens = await listSavedTokens(50)
      const matched = tokens.find(
        (t) => String(t.customerReference || '') === customerReference && Boolean(t.token),
      )
      if (matched) {
        if (!cardInfo.cardToken) cardInfo.cardToken = matched.token
        if (!cardInfo.agreementId && matched.agreementId) cardInfo.agreementId = matched.agreementId
        if (!cardInfo.maskedCard && matched.cardNumber) cardInfo.maskedCard = matched.cardNumber
      }
    } catch (err) {
      console.warn('[Subscription Webhook] listSavedTokens fallback error:', err)
    }
  }

  // Build updated paymentMethod if we received a new cardToken
  let updatedPaymentMethod: SubscriptionPaymentMethod | undefined
  if (cardInfo.cardToken) {
    updatedPaymentMethod = {
      provider: 'kashier',
      cardToken: encryptCardToken(cardInfo.cardToken),
      ...(cardInfo.agreementId ? { agreementId: cardInfo.agreementId } : {}),
      customerReference,
      ...(cardInfo.maskedCard ? { maskedCard: cardInfo.maskedCard } : {}),
      ...(cardInfo.brand ? { brand: cardInfo.brand } : {}),
      ...(cardInfo.expiryMonth ? { expiryMonth: String(cardInfo.expiryMonth) } : {}),
      ...(cardInfo.expiryYear ? { expiryYear: String(cardInfo.expiryYear) } : {}),
      savedAt: now,
    }
  }

  // Idempotency guard: if invoice is already paid, still save cardToken if it arrived later on webhook
  if (invoice.status === 'paid') {
    if (updatedPaymentMethod && (!sub.paymentMethod?.cardToken || !sub.paymentMethod?.agreementId)) {
      await subsCol.updateOne(
        { _id: sub._id },
        { $set: { paymentMethod: updatedPaymentMethod, updatedAt: now } },
      )
    }
    return { ok: true, alreadyProcessed: true }
  }

  // Atomically mark invoice as paid (prevents race between webhook & return URL)
  const claimInvoice = await invoicesCol.findOneAndUpdate(
    { _id: invoice._id, status: { $ne: 'paid' } },
    {
      $set: {
        status: 'paid',
        paidAt: now,
        updatedAt: now,
        ...(params.sessionId ? { kashierSessionId: params.sessionId } : {}),
        ...(params.transactionId ? { kashierTransactionId: params.transactionId } : {}),
      },
    },
    { returnDocument: 'after' },
  )

  if (!claimInvoice) {
    return { ok: true, alreadyProcessed: true }
  }

  const fromStatus = sub.status
  const contact = await resolveExpertContact(sub.expertId, sub.userId)

  if (invoice.kind === 'card_update') {
    const updateSet: Record<string, any> = {
      updatedAt: now,
      ...(updatedPaymentMethod ? { paymentMethod: updatedPaymentMethod } : {}),
    }

    // If subscription was past_due and this card_update charged the overdue renewal amount, reactivate!
    if (sub.status === 'past_due' && invoice.amountEGP >= PRO_PRICE_EGP) {
      const periodStart = now
      const periodEnd = nextPeriodEnd(now)
      updateSet.status = 'active'
      updateSet.plan = 'pro'
      updateSet.currentPeriodStart = periodStart
      updateSet.currentPeriodEnd = periodEnd
      updateSet.failedAttempts = 0
      updateSet.cancelAtPeriodEnd = false
    }

    await subsCol.updateOne(
      { _id: sub._id },
      {
        $set: updateSet,
        ...(updateSet.status === 'active'
          ? { $unset: { nextRetryAt: '', graceEndsAt: '', renewalLockUntil: '' } }
          : {}),
      },
    )

    // Automatically void / release the temporary EGP 1 card-verification hold so the expert isn't charged
    let voidedHold = false
    if (invoice.amountEGP <= 1) {
      const kashierOrderId =
        sessionPaymentDetails?.orderId ||
        params.eventData?.orderId ||
        params.queriedSession?.orderId
      const targetTxId =
        params.transactionId ||
        sessionPaymentDetails?.targetTransactionId ||
        params.eventData?.transactionId
      if (kashierOrderId) {
        const voidRes = await voidKashierOrder({
          orderId: String(kashierOrderId),
          amount: invoice.amountEGP,
          ...(targetTxId ? { targetTransactionId: String(targetTxId) } : {}),
        })
        voidedHold = voidRes.ok
      }
    }

    await logSubscriptionEvent({
      expertId: sub.expertId,
      subscriptionId: sub._id,
      invoiceId: invoice._id,
      event: 'card_updated',
      actor: params.actor || 'webhook',
      fromStatus,
      toStatus: updateSet.status || sub.status,
      amountEGP: invoice.amountEGP,
      message: `Saved card updated${cardInfo.maskedCard ? ` (${cardInfo.maskedCard})` : ''}${voidedHold ? ' · EGP 1 verification hold voided' : ''}`,
      metadata: {
        reference: invoice.reference,
        transactionId: params.transactionId,
        hasAgreementId: Boolean(cardInfo.agreementId),
        voidedHold,
      },
    })

    return { ok: true }
  }

  // Initial activation or renewal confirmation
  const isInitial = invoice.kind === 'initial'
  const periodStart = isInitial ? now : invoice.periodStart
  const periodEnd = isInitial ? nextPeriodEnd(now) : invoice.periodEnd

  await subsCol.updateOne(
    { _id: sub._id },
    {
      $set: {
        plan: 'pro',
        status: 'active',
        priceEGP: PRO_PRICE_EGP,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
        failedAttempts: 0,
        updatedAt: now,
        ...(updatedPaymentMethod ? { paymentMethod: updatedPaymentMethod } : {}),
      },
      $unset: {
        canceledAt: '',
        cancelReason: '',
        nextRetryAt: '',
        graceEndsAt: '',
        renewalLockUntil: '',
      },
    },
  )

  await logSubscriptionEvent({
    expertId: sub.expertId,
    subscriptionId: sub._id,
    invoiceId: invoice._id,
    event: isInitial ? 'activated' : 'renewed',
    actor: params.actor || 'webhook',
    fromStatus,
    toStatus: 'active',
    amountEGP: invoice.amountEGP,
    message: isInitial
      ? `Subscribed to BokBok Pro (EGP ${invoice.amountEGP}/30 days)`
      : `BokBok Pro renewed for 30 days (EGP ${invoice.amountEGP})`,
    metadata: {
      reference: invoice.reference,
      transactionId: params.transactionId,
      periodEnd: periodEnd.toISOString(),
      maskedCard: updatedPaymentMethod?.maskedCard,
      hasAgreementId: Boolean(updatedPaymentMethod?.agreementId),
    },
  })

  await sendSubscriptionEmail({
    to: contact.email,
    expertName: contact.name,
    kind: isInitial ? 'welcome_pro' : 'renewal_receipt',
    periodEnd,
    amountEGP: invoice.amountEGP,
    invoiceRef: invoice.reference,
  })

  return { ok: true }
}

/**
 * Records a failed subscription checkout or renewal attempt.
 */
export async function failSubscriptionPayment(params: {
  orderRef?: string | null
  sessionId?: string | null
  reason?: string | null
  actor?: 'webhook' | 'expert'
}): Promise<{ ok: boolean; reason?: string }> {
  const invoicesCol = await getSubscriptionInvoicesCollection()
  let invoice = params.orderRef
    ? await invoicesCol.findOne({ reference: params.orderRef })
    : null
  if (!invoice && params.sessionId) {
    invoice = await invoicesCol.findOne({ kashierSessionId: params.sessionId })
  }
  if (!invoice) return { ok: false, reason: 'invoice_not_found' }
  if (invoice.status === 'paid') return { ok: true }

  const finalReason = resolveFailureReason(params.reason, invoice.failureReason)
  const now = new Date()

  await invoicesCol.updateOne(
    { _id: invoice._id, status: { $ne: 'paid' } },
    {
      $set: {
        status: 'failed',
        failureReason: finalReason,
        updatedAt: now,
      },
    },
  )

  await logSubscriptionEvent({
    expertId: invoice.expertId,
    subscriptionId: invoice.subscriptionId,
    invoiceId: invoice._id,
    event: 'renewal_failed',
    actor: params.actor || 'webhook',
    amountEGP: invoice.amountEGP,
    message: `Subscription payment failed (${invoice.kind}): ${finalReason}`,
    metadata: { reference: invoice.reference, failureReason: finalReason },
  })

  return { ok: true }
}

/**
 * Entry point called by `/api/payments/kashier/webhook` when orderRef starts with `SUB-`.
 */
export async function handleSubscriptionWebhook(payload: Record<string, any>) {
  const eventData = payload.data || payload

  const orderRef =
    eventData.merchantOrderId ||
    eventData.order ||
    eventData.orderId ||
    eventData.orderReference ||
    payload.merchantOrderId ||
    payload.order

  const sessionId =
    eventData.sessionId ||
    eventData._id ||
    eventData.id ||
    payload.sessionId ||
    payload._id

  const transactionId =
    eventData.transactionId ||
    eventData.kashierTxId ||
    eventData.kashierOrderId ||
    payload.transactionId

  const rawProcessedDate =
    eventData.processedAt ||
    eventData.paidAt ||
    eventData.updatedAt ||
    payload.timestamp
  const parsedDate = rawProcessedDate ? new Date(rawProcessedDate) : new Date()
  const processedAt = !Number.isNaN(parsedDate.getTime()) ? parsedDate : new Date()

  const eventName = String(payload.event || eventData.event || '').toLowerCase()
  const isExplicitFailure =
    eventName.includes('expire') ||
    eventName.includes('cancel') ||
    eventName.includes('abandon') ||
    eventName.includes('fail')

  let success =
    !isExplicitFailure && (isPaymentSuccessful(eventData) || isPaymentSuccessful(payload))

  let queriedSession: any = null
  if (!success && !isExplicitFailure && sessionId) {
    try {
      queriedSession = await getPaymentSession(sessionId)
      success = isPaymentSuccessful(queriedSession)
    } catch (err) {
      console.warn('[Subscription Webhook] getPaymentSession fallback error:', err)
    }
  }

  if (success) {
    return confirmSubscriptionPayment({
      orderRef,
      sessionId,
      transactionId: transactionId || queriedSession?.transactionId,
      eventData,
      queriedSession,
      processedAt,
      actor: 'webhook',
    })
  }

  const reason =
    eventData.failureReason ||
    eventData.declinedReason ||
    queriedSession?.failureReason ||
    queriedSession?.declinedReason ||
    eventData.status ||
    eventData.paymentStatus ||
    'FAILED'

  return failSubscriptionPayment({
    orderRef,
    sessionId,
    reason,
    actor: 'webhook',
  })
}
