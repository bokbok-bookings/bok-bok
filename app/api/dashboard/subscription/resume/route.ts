import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { getSubscriptionsCollection, toObjectId } from '@/lib/db'
import { summarizeSubscriptionForClient } from '@/lib/subscriptions/entitlements'
import { logSubscriptionEvent } from '@/lib/subscriptions/server'

export const dynamic = 'force-dynamic'

/**
 * POST /api/dashboard/subscription/resume
 * Resumes a canceled Pro subscription before `currentPeriodEnd`.
 */
export async function POST() {
  try {
    const session = await getSession()
    if (!session || !session.expertId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const expertOid = toObjectId(session.expertId)
    const userOid = toObjectId(session.userId)
    const subsCol = await getSubscriptionsCollection()
    const sub = await subsCol.findOne({ expertId: expertOid })

    const now = new Date()
    if (!sub || sub.status !== 'canceled' || !sub.currentPeriodEnd || sub.currentPeriodEnd <= now) {
      return NextResponse.json(
        { success: false, error: 'Subscription cannot be resumed. Please subscribe again.' },
        { status: 400 },
      )
    }

    const updated = await subsCol.findOneAndUpdate(
      { _id: sub._id },
      {
        $set: {
          status: 'active',
          cancelAtPeriodEnd: false,
          updatedAt: now,
        },
        $unset: { canceledAt: '', cancelReason: '' },
      },
      { returnDocument: 'after' },
    )

    await logSubscriptionEvent({
      expertId: expertOid,
      subscriptionId: sub._id,
      event: 'resumed',
      actor: 'expert',
      actorId: userOid,
      fromStatus: 'canceled',
      toStatus: 'active',
      message: `Resumed Pro subscription (next renewal ${sub.currentPeriodEnd.toISOString().slice(0, 10)})`,
    })

    return NextResponse.json({
      success: true,
      data: summarizeSubscriptionForClient(updated, now),
    })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to resume subscription' },
      { status: 500 },
    )
  }
}
