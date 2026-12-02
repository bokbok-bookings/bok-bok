import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import { getSession } from '@/lib/auth/session'
import {
  getSubscriptionsCollection,
  getSubscriptionInvoicesCollection,
  getExpertsCollection,
  getUsersCollection,
  toObjectId,
} from '@/lib/db'
import { createSubscriptionSession } from '@/lib/kashier'
import {
  PRO_PRICE_EGP,
  buildSubscriptionOrderRef,
  nextPeriodEnd,
} from '@/lib/subscriptions/entitlements'
import { logSubscriptionEvent } from '@/lib/subscriptions/server'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/**
 * POST /api/dashboard/subscription/card
 * Starts a Kashier Save Token hosted session to update the saved card on file.
 * - If `past_due`: charges EGP 399 to immediately settle the overdue renewal + save the new card.
 * - If `active` / `canceled`: charges EGP 1 card-verification auth to vault the new card.
 */
export async function POST(request: Request) {
  try {
    const session = await getSession()
    if (!session || !session.expertId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const rl = checkRateLimit(request, `sub-card:${session.userId}`, 10, 60_000)
    if (!rl.allowed) {
      return NextResponse.json({ success: false, error: 'Too many requests.' }, { status: 429 })
    }

    const body = await request.json().catch(() => ({}))
    const display: 'en' | 'ar' = body.display === 'ar' ? 'ar' : 'en'
    const embed = Boolean(body.embed)

    const expertOid = toObjectId(session.expertId)
    const userOid = toObjectId(session.userId)

    const [subsCol, invoicesCol, expertsCol, usersCol] = await Promise.all([
      getSubscriptionsCollection(),
      getSubscriptionInvoicesCollection(),
      getExpertsCollection(),
      getUsersCollection(),
    ])

    const [sub, expert, user] = await Promise.all([
      subsCol.findOne({ expertId: expertOid }),
      expertsCol.findOne({ _id: expertOid }),
      usersCol.findOne({ _id: userOid }),
    ])

    if (!sub || !sub._id || !expert || !user) {
      return NextResponse.json(
        { success: false, error: 'No subscription found to update card for.' },
        { status: 400 },
      )
    }

    const now = new Date()
    const isPastDue = sub.status === 'past_due'
    const amountEGP = isPastDue ? PRO_PRICE_EGP : 1
    const orderRef = buildSubscriptionOrderRef(session.expertId, 'card_update', now)
    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || new URL(request.url).origin
    const merchantRedirect = `${origin}/api/payments/kashier/subscription-return${embed ? '?embed=1&kind=card' : ''}`

    const kashierSession = await createSubscriptionSession({
      order: orderRef,
      amount: amountEGP,
      currency: 'EGP',
      merchantRedirect,
      display,
      // Authorize-only hold for EGP 1 card verification (automatically voided once token is saved)
      manualCapture: !isPastDue,
      description: isPastDue
        ? 'BokBok Pro Billing Card Renewal'
        : 'BokBok Pro Billing Card Verification',
      customer: {
        reference: session.expertId,
        email: user.email,
        name: expert.name || user.displayName || user.email,
      },
      metaData: {
        kind: 'subscription_card_change',
        expertId: session.expertId,
        subscriptionId: sub._id.toString(),
      },
    })

    const invoiceId = new ObjectId()
    await invoicesCol.insertOne({
      _id: invoiceId,
      subscriptionId: sub._id,
      expertId: expertOid,
      reference: orderRef,
      kind: 'card_update',
      periodStart: now,
      periodEnd: isPastDue ? nextPeriodEnd(now) : sub.currentPeriodEnd,
      amountEGP,
      status: 'pending',
      attempt: 1,
      kashierSessionId: kashierSession.sessionId,
      createdAt: now,
      updatedAt: now,
    })

    await logSubscriptionEvent({
      expertId: expertOid,
      subscriptionId: sub._id,
      invoiceId,
      event: 'checkout_started',
      actor: 'expert',
      actorId: userOid,
      fromStatus: sub.status,
      amountEGP,
      message: `Started card update checkout (${orderRef})`,
    })

    return NextResponse.json({
      success: true,
      sessionUrl: kashierSession.sessionUrl,
      reference: orderRef,
    })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to start card update' },
      { status: 500 },
    )
  }
}
