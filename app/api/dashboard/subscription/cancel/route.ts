import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import {
  getSubscriptionsCollection,
  getExpertsCollection,
  getUsersCollection,
  toObjectId,
} from '@/lib/db'
import { hasProAccess, summarizeSubscriptionForClient } from '@/lib/subscriptions/entitlements'
import { logSubscriptionEvent } from '@/lib/subscriptions/server'
import { sendSubscriptionEmail } from '@/lib/subscriptions/emails'

export const dynamic = 'force-dynamic'

/**
 * POST /api/dashboard/subscription/cancel
 * Cancels auto-renewal at period end (`cancelAtPeriodEnd = true`).
 * The expert keeps full Pro access until `currentPeriodEnd`.
 */
export async function POST(request: Request) {
  try {
    const session = await getSession()
    if (!session || !session.expertId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json().catch(() => ({}))
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : undefined

    const expertOid = toObjectId(session.expertId)
    const userOid = toObjectId(session.userId)
    const subsCol = await getSubscriptionsCollection()
    const sub = await subsCol.findOne({ expertId: expertOid })

    const now = new Date()
    if (!sub || !hasProAccess(sub, now)) {
      return NextResponse.json(
        { success: false, error: 'No active Pro subscription to cancel.' },
        { status: 400 },
      )
    }

    if (sub.status === 'canceled' && sub.cancelAtPeriodEnd) {
      return NextResponse.json({
        success: true,
        data: summarizeSubscriptionForClient(sub, now),
        message: 'Subscription is already scheduled to cancel at period end.',
      })
    }

    const fromStatus = sub.status
    const updated = await subsCol.findOneAndUpdate(
      { _id: sub._id },
      {
        $set: {
          status: 'canceled',
          cancelAtPeriodEnd: true,
          canceledAt: now,
          ...(reason ? { cancelReason: reason } : {}),
          updatedAt: now,
        },
        $unset: { nextRetryAt: '' },
      },
      { returnDocument: 'after' },
    )

    await logSubscriptionEvent({
      expertId: expertOid,
      subscriptionId: sub._id,
      event: 'canceled',
      actor: 'expert',
      actorId: userOid,
      fromStatus,
      toStatus: 'canceled',
      message: `Canceled Pro auto-renewal. Access continues until ${sub.currentPeriodEnd.toISOString().slice(0, 10)}.`,
      metadata: { reason, currentPeriodEnd: sub.currentPeriodEnd.toISOString() },
    })

    const [expertsCol, usersCol] = await Promise.all([getExpertsCollection(), getUsersCollection()])
    const [expert, user] = await Promise.all([
      expertsCol.findOne({ _id: expertOid }, { projection: { name: 1 } }),
      usersCol.findOne({ _id: userOid }, { projection: { email: 1, displayName: 1 } }),
    ])

    if (user?.email) {
      await sendSubscriptionEmail({
        to: user.email,
        expertName: expert?.name || user.displayName || 'Expert',
        kind: 'canceled_confirmation',
        periodEnd: sub.currentPeriodEnd,
      })
    }

    return NextResponse.json({
      success: true,
      data: summarizeSubscriptionForClient(updated, now),
    })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to cancel subscription' },
      { status: 500 },
    )
  }
}
