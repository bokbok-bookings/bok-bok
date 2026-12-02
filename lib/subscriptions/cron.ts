import 'server-only'
import { ObjectId } from 'mongodb'
import {
  getSubscriptionsCollection,
  getSubscriptionInvoicesCollection,
  getExpertsCollection,
  getUsersCollection,
  type SubscriptionDoc,
} from '@/lib/db'
import {
  chargeSavedCard,
  deleteSavedToken,
  type ChargeSavedCardParams,
  type ChargeSavedCardResponse,
} from '@/lib/kashier'
import { decryptCardToken } from '@/lib/subscriptions/crypto'
import {
  PRO_PRICE_EGP,
  MAX_RENEWAL_ATTEMPTS,
  buildSubscriptionOrderRef,
  computeGraceEndsAt,
  nextPeriodEnd,
} from '@/lib/subscriptions/entitlements'
import { logSubscriptionEvent } from '@/lib/subscriptions/server'
import { sendSubscriptionEmail } from '@/lib/subscriptions/emails'

const LOOKAHEAD_MS = 24 * 60 * 60 * 1000 // 24h lookahead for daily 12 AM Vercel Hobby cron
const LOCK_DURATION_MS = 10 * 60 * 1000 // 10-minute lock per subscription
const BATCH_LIMIT = 25

export interface SubscriptionCronSummary {
  ranAt: string
  renewed: number
  retriedSucceeded: number
  failed: number
  expired: number
  cleanedIncomplete: number
  remindersSent: number
  errors: string[]
}

export interface ProcessSubscriptionCycleDeps {
  now?: Date
  chargeFn?: (params: ChargeSavedCardParams) => Promise<ChargeSavedCardResponse>
  deleteTokenFn?: (token: string) => Promise<boolean>
}

async function resolveExpertContact(expertId: ObjectId, userId: ObjectId) {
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

async function expireSubscription(
  sub: SubscriptionDoc,
  now: Date,
  reason: string,
  deleteTokenFn: (token: string) => Promise<boolean>,
) {
  const subsCol = await getSubscriptionsCollection()
  const fromStatus = sub.status

  // Delete vaulted card token at Kashier if present
  let tokenDeleted = false
  if (sub.paymentMethod?.cardToken) {
    try {
      const plaintextToken = decryptCardToken(sub.paymentMethod.cardToken)
      tokenDeleted = await deleteTokenFn(plaintextToken)
    } catch (err) {
      console.warn('[Subscription Cron] Token decrypt/delete warning:', err)
    }
  }

  await subsCol.updateOne(
    { _id: sub._id },
    {
      $set: {
        plan: 'hobby',
        status: 'expired',
        cancelAtPeriodEnd: false,
        updatedAt: now,
      },
      $unset: {
        paymentMethod: '',
        nextRetryAt: '',
        graceEndsAt: '',
        renewalLockUntil: '',
      },
    },
  )

  await logSubscriptionEvent({
    expertId: sub.expertId,
    subscriptionId: sub._id,
    event: 'expired',
    actor: 'cron',
    fromStatus,
    toStatus: 'expired',
    message: `Subscription expired (${reason}). Account reverted to Hobby (Egypt only); international services preserved.`,
    metadata: { reason, tokenDeleted },
    createdAt: now,
  })

  if (tokenDeleted) {
    await logSubscriptionEvent({
      expertId: sub.expertId,
      subscriptionId: sub._id,
      event: 'card_deleted',
      actor: 'cron',
      message: 'Deleted vaulted Kashier card token upon subscription expiry.',
      createdAt: now,
    })
  }

  const contact = await resolveExpertContact(sub.expertId, sub.userId)
  if (contact.email) {
    await sendSubscriptionEmail({
      to: contact.email,
      expertName: contact.name,
      kind: 'pro_expired',
      periodEnd: sub.currentPeriodEnd,
    })
  }
}

/**
 * Daily 12 AM subscription renewal, dunning retry, expiry, and reminder engine.
 * Idempotent and safe under concurrent invocations via atomic locking & unique renewal index.
 */
export async function processSubscriptionCycle(
  deps: ProcessSubscriptionCycleDeps = {},
): Promise<SubscriptionCronSummary> {
  const now = deps.now ?? new Date()
  const chargeFn = deps.chargeFn ?? chargeSavedCard
  const deleteTokenFn = deps.deleteTokenFn ?? deleteSavedToken

  const summary: SubscriptionCronSummary = {
    ranAt: now.toISOString(),
    renewed: 0,
    retriedSucceeded: 0,
    failed: 0,
    expired: 0,
    cleanedIncomplete: 0,
    remindersSent: 0,
    errors: [],
  }

  const subsCol = await getSubscriptionsCollection()
  const invoicesCol = await getSubscriptionInvoicesCollection()
  const lockUntil = new Date(now.getTime() + LOCK_DURATION_MS)
  const renewalCutoff = new Date(now.getTime() + LOOKAHEAD_MS)

  // -------------------------------------------------------------------------
  // 1. Renew active subscriptions due within the next 24 hours
  // -------------------------------------------------------------------------
  const dueActive = await subsCol
    .find({
      status: 'active',
      cancelAtPeriodEnd: false,
      currentPeriodEnd: { $lte: renewalCutoff },
      $or: [{ renewalLockUntil: { $exists: false } }, { renewalLockUntil: { $lte: now } }],
    })
    .limit(BATCH_LIMIT)
    .toArray()

  for (const candidate of dueActive) {
    if (!candidate._id) continue

    // Atomic claim lock
    const claimed = await subsCol.findOneAndUpdate(
      {
        _id: candidate._id,
        status: 'active',
        cancelAtPeriodEnd: false,
        $or: [{ renewalLockUntil: { $exists: false } }, { renewalLockUntil: { $lte: now } }],
      },
      { $set: { renewalLockUntil: lockUntil, updatedAt: now } },
      { returnDocument: 'after' },
    )
    if (!claimed) continue

    const periodStart = claimed.currentPeriodEnd
    const periodEnd = nextPeriodEnd(periodStart)
    const amountEGP = claimed.priceEGP || PRO_PRICE_EGP
    // Let buildSubscriptionOrderRef add a unique random suffix so two different periods
    // on the same UTC date never collide on the `reference` unique index.
    // Period-level idempotency is enforced by `sub_renewal_period_unique` on (subscriptionId, periodStart, kind).
    const orderRef = buildSubscriptionOrderRef(claimed.expertId.toString(), 'renewal', periodStart)

    // Insert idempotent renewal invoice (unique index on subscriptionId + periodStart + kind='renewal')
    const invoiceId = new ObjectId()
    try {
      await invoicesCol.insertOne({
        _id: invoiceId,
        subscriptionId: claimed._id!,
        expertId: claimed.expertId,
        reference: orderRef,
        kind: 'renewal',
        periodStart,
        periodEnd,
        amountEGP,
        status: 'pending',
        attempt: 1,
        createdAt: now,
        updatedAt: now,
      })
    } catch (err: any) {
      // Duplicate key (11000) on sub_renewal_period_unique -> already invoiced for this period; release lock & skip
      await subsCol.updateOne({ _id: claimed._id }, { $unset: { renewalLockUntil: '' } })
      if (err?.code === 11000 && String(err?.message || '').includes('sub_renewal_period_unique')) {
        continue
      }
      summary.errors.push(`Invoice insert error for ${claimed.expertId}: ${err?.message}`)
      continue
    }

    try {
      if (!claimed.paymentMethod?.cardToken) {
        throw new Error('NO_SAVED_CARD_TOKEN')
      }

      const plaintextToken = decryptCardToken(claimed.paymentMethod.cardToken)
      const chargeRes = await chargeFn({
        orderRef,
        amount: amountEGP,
        currency: 'EGP',
        cardToken: plaintextToken,
        agreementId: claimed.paymentMethod.agreementId,
        customerReference: claimed.paymentMethod.customerReference || claimed.expertId.toString(),
      })

      if (chargeRes.success) {
        await invoicesCol.updateOne(
          { _id: invoiceId },
          {
            $set: {
              status: 'paid',
              paidAt: now,
              kashierTransactionId: chargeRes.transactionId,
              updatedAt: now,
            },
          },
        )
        await subsCol.updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: 'active',
              plan: 'pro',
              currentPeriodStart: periodStart,
              currentPeriodEnd: periodEnd,
              failedAttempts: 0,
              updatedAt: now,
            },
            $unset: { renewalLockUntil: '', nextRetryAt: '', graceEndsAt: '' },
          },
        )
        await logSubscriptionEvent({
          expertId: claimed.expertId,
          subscriptionId: claimed._id,
          invoiceId,
          event: 'renewed',
          actor: 'cron',
          fromStatus: 'active',
          toStatus: 'active',
          amountEGP,
          message: `Auto-renewed BokBok Pro for 30 days (EGP ${amountEGP})`,
          metadata: { reference: orderRef, transactionId: chargeRes.transactionId, periodEnd: periodEnd.toISOString() },
          createdAt: now,
        })
        const contact = await resolveExpertContact(claimed.expertId, claimed.userId)
        if (contact.email) {
          await sendSubscriptionEmail({
            to: contact.email,
            expertName: contact.name,
            kind: 'renewal_receipt',
            periodEnd,
            amountEGP,
            invoiceRef: orderRef,
          })
        }
        summary.renewed++
      } else {
        throw new Error(chargeRes.failureReason || 'CHARGE_DECLINED')
      }
    } catch (err: any) {
      const reason = String(err?.message || 'RENEWAL_FAILED')
      const graceEndsAt = computeGraceEndsAt(claimed.currentPeriodEnd)
      const nextRetryAt = new Date(now.getTime() + 24 * 60 * 60 * 1000)

      await invoicesCol.updateOne(
        { _id: invoiceId },
        { $set: { status: 'failed', failureReason: reason, updatedAt: now } },
      )
      await subsCol.updateOne(
        { _id: claimed._id },
        {
          $set: {
            status: 'past_due',
            failedAttempts: 1,
            nextRetryAt,
            graceEndsAt,
            updatedAt: now,
          },
          $unset: { renewalLockUntil: '' },
        },
      )
      await logSubscriptionEvent({
        expertId: claimed.expertId,
        subscriptionId: claimed._id,
        invoiceId,
        event: 'renewal_failed',
        actor: 'cron',
        fromStatus: 'active',
        toStatus: 'past_due',
        amountEGP,
        message: `Renewal attempt 1 failed: ${reason}. Grace period until ${graceEndsAt.toISOString().slice(0, 10)}.`,
        metadata: { reference: orderRef, failureReason: reason },
        createdAt: now,
      })
      const contact = await resolveExpertContact(claimed.expertId, claimed.userId)
      if (contact.email) {
        await sendSubscriptionEmail({
          to: contact.email,
          expertName: contact.name,
          kind: 'payment_failed',
          periodEnd: graceEndsAt,
          amountEGP,
          failureReason: reason,
        })
      }
      summary.failed++
    }
  }

  // -------------------------------------------------------------------------
  // 2. Retry past_due subscriptions whose nextRetryAt has arrived
  // -------------------------------------------------------------------------
  const dueRetries = await subsCol
    .find({
      status: 'past_due',
      nextRetryAt: { $lte: now },
      failedAttempts: { $lt: MAX_RENEWAL_ATTEMPTS },
      graceEndsAt: { $gt: now },
      $or: [{ renewalLockUntil: { $exists: false } }, { renewalLockUntil: { $lte: now } }],
    })
    .limit(BATCH_LIMIT)
    .toArray()

  for (const candidate of dueRetries) {
    if (!candidate._id) continue
    const claimed = await subsCol.findOneAndUpdate(
      {
        _id: candidate._id,
        status: 'past_due',
        $or: [{ renewalLockUntil: { $exists: false } }, { renewalLockUntil: { $lte: now } }],
      },
      { $set: { renewalLockUntil: lockUntil, updatedAt: now } },
      { returnDocument: 'after' },
    )
    if (!claimed) continue

    const nextAttempt = (claimed.failedAttempts || 1) + 1
    const amountEGP = claimed.priceEGP || PRO_PRICE_EGP
    const periodStart = claimed.currentPeriodEnd
    const periodEnd = nextPeriodEnd(periodStart)
    const orderRef = buildSubscriptionOrderRef(
      claimed.expertId.toString(),
      'renewal',
      now,
      `R${nextAttempt}`,
    )

    try {
      if (!claimed.paymentMethod?.cardToken) throw new Error('NO_SAVED_CARD_TOKEN')
      const plaintextToken = decryptCardToken(claimed.paymentMethod.cardToken)
      const chargeRes = await chargeFn({
        orderRef,
        amount: amountEGP,
        currency: 'EGP',
        cardToken: plaintextToken,
        agreementId: claimed.paymentMethod.agreementId,
        customerReference: claimed.paymentMethod.customerReference || claimed.expertId.toString(),
      })

      if (chargeRes.success) {
        await invoicesCol.updateOne(
          { subscriptionId: claimed._id, periodStart, kind: 'renewal' },
          {
            $set: {
              status: 'paid',
              attempt: nextAttempt,
              paidAt: now,
              kashierTransactionId: chargeRes.transactionId,
              updatedAt: now,
            },
          },
        )
        await subsCol.updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: 'active',
              plan: 'pro',
              currentPeriodStart: periodStart,
              currentPeriodEnd: periodEnd,
              failedAttempts: 0,
              updatedAt: now,
            },
            $unset: { renewalLockUntil: '', nextRetryAt: '', graceEndsAt: '' },
          },
        )
        await logSubscriptionEvent({
          expertId: claimed.expertId,
          subscriptionId: claimed._id,
          event: 'retry_succeeded',
          actor: 'cron',
          fromStatus: 'past_due',
          toStatus: 'active',
          amountEGP,
          message: `Renewal retry #${nextAttempt} succeeded (EGP ${amountEGP})`,
          metadata: { reference: orderRef, transactionId: chargeRes.transactionId },
          createdAt: now,
        })
        const contact = await resolveExpertContact(claimed.expertId, claimed.userId)
        if (contact.email) {
          await sendSubscriptionEmail({
            to: contact.email,
            expertName: contact.name,
            kind: 'renewal_receipt',
            periodEnd,
            amountEGP,
            invoiceRef: orderRef,
          })
        }
        summary.retriedSucceeded++
      } else {
        throw new Error(chargeRes.failureReason || 'RETRY_DECLINED')
      }
    } catch (err: any) {
      const reason = String(err?.message || 'RETRY_FAILED')
      const nextRetryAt = new Date(now.getTime() + 24 * 60 * 60 * 1000)

      await subsCol.updateOne(
        { _id: claimed._id },
        {
          $set: {
            failedAttempts: nextAttempt,
            nextRetryAt,
            updatedAt: now,
          },
          $unset: { renewalLockUntil: '' },
        },
      )
      await logSubscriptionEvent({
        expertId: claimed.expertId,
        subscriptionId: claimed._id,
        event: 'renewal_failed',
        actor: 'cron',
        fromStatus: 'past_due',
        toStatus: 'past_due',
        amountEGP,
        message: `Renewal retry #${nextAttempt} failed: ${reason}`,
        metadata: { reference: orderRef, failureReason: reason },
        createdAt: now,
      })
      summary.failed++
    }
  }

  // -------------------------------------------------------------------------
  // 3. Expire canceled subscriptions past currentPeriodEnd + past_due past grace/retries
  // -------------------------------------------------------------------------
  const toExpire = await subsCol
    .find({
      $or: [
        { status: 'canceled', currentPeriodEnd: { $lte: now } },
        { status: 'past_due', graceEndsAt: { $lte: now } },
        { status: 'past_due', failedAttempts: { $gte: MAX_RENEWAL_ATTEMPTS } },
      ],
    })
    .limit(BATCH_LIMIT * 2)
    .toArray()

  for (const sub of toExpire) {
    try {
      const reason =
        sub.status === 'canceled'
          ? 'canceled_period_ended'
          : sub.failedAttempts >= MAX_RENEWAL_ATTEMPTS
            ? 'max_retries_exhausted'
            : 'grace_period_ended'
      await expireSubscription(sub, now, reason, deleteTokenFn)
      summary.expired++
    } catch (err: any) {
      summary.errors.push(`Expire error for ${sub.expertId}: ${err?.message}`)
    }
  }

  // -------------------------------------------------------------------------
  // 4. Clean up stale incomplete checkouts (> 24h old)
  // -------------------------------------------------------------------------
  const staleCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  const staleInvoices = await invoicesCol.updateMany(
    { status: 'pending', createdAt: { $lte: staleCutoff } },
    { $set: { status: 'failed', failureReason: 'EXPIRED', updatedAt: now } },
  )
  summary.cleanedIncomplete = staleInvoices.modifiedCount

  // -------------------------------------------------------------------------
  // 5. Upcoming renewal / cancellation-ending reminders (3 days before period end)
  // -------------------------------------------------------------------------
  const in3DaysStart = new Date(now.getTime() + 2.5 * 24 * 60 * 60 * 1000)
  const in3DaysEnd = new Date(now.getTime() + 3.5 * 24 * 60 * 60 * 1000)
  const upcomingSubs = await subsCol
    .find({
      status: { $in: ['active', 'canceled'] },
      currentPeriodEnd: { $gte: in3DaysStart, $lte: in3DaysEnd },
    })
    .limit(BATCH_LIMIT)
    .toArray()

  for (const sub of upcomingSubs) {
    try {
      const contact = await resolveExpertContact(sub.expertId, sub.userId)
      if (!contact.email) continue
      const sent = await sendSubscriptionEmail({
        to: contact.email,
        expertName: contact.name,
        kind: sub.status === 'canceled' ? 'ending_soon_canceled' : 'renewal_upcoming',
        periodEnd: sub.currentPeriodEnd,
        amountEGP: sub.priceEGP || PRO_PRICE_EGP,
      })
      if (sent) summary.remindersSent++
    } catch {
      // ignore non-critical reminder errors
    }
  }

  return summary
}
