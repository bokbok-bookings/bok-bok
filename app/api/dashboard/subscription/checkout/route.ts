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
  hasProAccess,
  nextPeriodEnd,
} from '@/lib/subscriptions/entitlements'
import { logSubscriptionEvent } from '@/lib/subscriptions/server'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/**
 * POST /api/dashboard/subscription/checkout
 * Starts a Kashier Save Token hosted checkout session for BokBok Pro (EGP 399 / 30 days).
 */
export async function POST(request: Request) {
  try {
    const session = await getSession()
    if (!session || (session.role !== 'expert' && session.role !== 'admin')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    if (!session.expertId) {
      return NextResponse.json({ success: false, error: 'Expert profile required' }, { status: 400 })
    }

    const rl = checkRateLimit(request, `sub-checkout:${session.userId}`, 10, 60_000)
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many checkout attempts. Please wait a minute.' },
        { status: 429 },
      )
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

    const [existingSub, expert, user] = await Promise.all([
      subsCol.findOne({ expertId: expertOid }),
      expertsCol.findOne({ _id: expertOid }),
      usersCol.findOne({ _id: userOid }),
    ])

    if (!expert || !user) {
      return NextResponse.json({ success: false, error: 'Expert account not found' }, { status: 404 })
    }

    const now = new Date()
    if (existingSub && existingSub.status === 'active' && hasProAccess(existingSub, now)) {
      return NextResponse.json(
        { success: false, error: 'You already have an active Pro subscription.' },
        { status: 400 },
      )
    }

    // If user canceled earlier and still has active Pro time, guide them to Resume instead
    if (existingSub && existingSub.status === 'canceled' && hasProAccess(existingSub, now)) {
      return NextResponse.json(
        {
          success: false,
          code: 'CAN_RESUME',
          error: 'Your Pro plan is still active until period end. Click Resume to keep it active.',
        },
        { status: 400 },
      )
    }

    const periodStart = now
    const periodEnd = nextPeriodEnd(now)
    const fromStatus = existingSub?.status ?? 'none'

    let subscriptionId: ObjectId
    if (existingSub?._id) {
      subscriptionId = existingSub._id
      await subsCol.updateOne(
        { _id: existingSub._id },
        {
          $set: {
            plan: 'pro',
            status: 'incomplete',
            priceEGP: PRO_PRICE_EGP,
            cancelAtPeriodEnd: false,
            updatedAt: now,
          },
        },
      )
    } else {
      subscriptionId = new ObjectId()
      await subsCol.insertOne({
        _id: subscriptionId,
        expertId: expertOid,
        userId: userOid,
        plan: 'pro',
        status: 'incomplete',
        priceEGP: PRO_PRICE_EGP,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodStart, // Not entitled until payment confirmed
        cancelAtPeriodEnd: false,
        failedAttempts: 0,
        createdAt: now,
        updatedAt: now,
      })
    }

    const orderRef = buildSubscriptionOrderRef(session.expertId, 'initial', now)
    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || new URL(request.url).origin
    const merchantRedirect = `${origin}/api/payments/kashier/subscription-return${embed ? '?embed=1&kind=initial' : ''}`

    const kashierSession = await createSubscriptionSession({
      order: orderRef,
      amount: PRO_PRICE_EGP,
      currency: 'EGP',
      merchantRedirect,
      display,
      description: 'BokBok Pro Monthly Subscription (EGP 399 / 30 days)',
      customer: {
        reference: session.expertId,
        email: user.email,
        name: expert.name || user.displayName || user.email,
        ...(user.phone ? { phone: user.phone } : {}),
      },
      metaData: {
        kind: 'subscription_initial',
        expertId: session.expertId,
        subscriptionId: subscriptionId.toString(),
      },
    })

    const invoiceId = new ObjectId()
    await invoicesCol.insertOne({
      _id: invoiceId,
      subscriptionId,
      expertId: expertOid,
      reference: orderRef,
      kind: 'initial',
      periodStart,
      periodEnd,
      amountEGP: PRO_PRICE_EGP,
      status: 'pending',
      attempt: 1,
      kashierSessionId: kashierSession.sessionId,
      createdAt: now,
      updatedAt: now,
    })

    await logSubscriptionEvent({
      expertId: expertOid,
      subscriptionId,
      invoiceId,
      event: 'checkout_started',
      actor: 'expert',
      actorId: userOid,
      fromStatus,
      toStatus: 'incomplete',
      amountEGP: PRO_PRICE_EGP,
      message: `Started BokBok Pro checkout (${orderRef})`,
      metadata: { reference: orderRef, sessionId: kashierSession.sessionId },
    })

    return NextResponse.json({
      success: true,
      sessionUrl: kashierSession.sessionUrl,
      sessionId: kashierSession.sessionId,
      reference: orderRef,
    })
  } catch (error: any) {
    console.error('[Subscription Checkout Error]:', error)
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to start subscription checkout' },
      { status: 500 },
    )
  }
}
