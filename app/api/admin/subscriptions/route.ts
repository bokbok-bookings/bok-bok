import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import { getSession } from '@/lib/auth/session'
import {
  getSubscriptionsCollection,
  getSubscriptionLogsCollection,
  getExpertsCollection,
  getUsersCollection,
  toObjectId,
} from '@/lib/db'
import {
  PRO_PRICE_EGP,
  hasProAccess,
  nextPeriodEnd,
  summarizeSubscriptionForClient,
} from '@/lib/subscriptions/entitlements'
import { logSubscriptionEvent } from '@/lib/subscriptions/server'
import { processSubscriptionCycle } from '@/lib/subscriptions/cron'

export const dynamic = 'force-dynamic'

/**
 * GET /api/admin/subscriptions
 * Lists all subscriptions enriched with expert info, plus optional `?expertId=` for per-expert logs.
 */
export async function GET(request: Request) {
  try {
    const session = await getSession()
    if (!session || session.role !== 'admin') {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const expertIdParam = searchParams.get('expertId')

    if (expertIdParam) {
      const expertOid = toObjectId(expertIdParam)
      const logsCol = await getSubscriptionLogsCollection()
      const logs = await logsCol
        .find({ expertId: expertOid })
        .sort({ createdAt: -1 })
        .limit(100)
        .toArray()
      return NextResponse.json({
        success: true,
        logs: logs.map((l) => ({
          ...l,
          _id: l._id?.toString(),
          expertId: l.expertId.toString(),
          subscriptionId: l.subscriptionId?.toString(),
          invoiceId: l.invoiceId?.toString(),
          actorId: l.actorId?.toString(),
        })),
      })
    }

    const [subsCol, expertsCol, usersCol] = await Promise.all([
      getSubscriptionsCollection(),
      getExpertsCollection(),
      getUsersCollection(),
    ])

    const [subs, experts] = await Promise.all([
      subsCol.find({}).sort({ updatedAt: -1 }).toArray(),
      expertsCol
        .find({ isDeleted: { $ne: true } })
        .project({ name: 1, slug: 1, userId: 1, location: 1, status: 1 })
        .toArray(),
    ])

    const userIds = experts.map((e) => e.userId).filter(Boolean) as ObjectId[]
    const users =
      userIds.length > 0
        ? await usersCol
            .find({ _id: { $in: userIds } })
            .project({ email: 1, displayName: 1 })
            .toArray()
        : []

    const userMap = new Map(users.map((u) => [u._id.toString(), u]))
    const subMap = new Map(subs.map((s) => [s.expertId.toString(), s]))
    const now = new Date()

    const rows = experts.map((exp) => {
      const sub = subMap.get(exp._id.toString()) || null
      const user = exp.userId ? userMap.get(exp.userId.toString()) : null
      const summary = summarizeSubscriptionForClient(sub, now)
      return {
        expertId: exp._id.toString(),
        expertName: exp.name,
        expertSlug: exp.slug,
        expertLocation: exp.location || '',
        expertEmail: user?.email || '',
        subscriptionId: sub?._id?.toString() || null,
        ...summary,
      }
    })

    // Sort Pro / active / past_due / canceled first
    rows.sort((a, b) => Number(b.hasProAccess) - Number(a.hasProAccess))

    const stats = {
      totalExperts: rows.length,
      proActive: rows.filter((r) => r.hasProAccess).length,
      hobby: rows.filter((r) => !r.hasProAccess).length,
      canceledPendingExpiry: rows.filter((r) => r.status === 'canceled' && r.hasProAccess).length,
      pastDue: rows.filter((r) => r.status === 'past_due').length,
      mrrEGP: rows.filter((r) => r.status === 'active' && r.hasProAccess).length * PRO_PRICE_EGP,
    }

    return NextResponse.json({ success: true, stats, data: rows })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to load subscriptions' },
      { status: 500 },
    )
  }
}

/**
 * POST /api/admin/subscriptions
 * Admin actions:
 * - { action: 'grant_pro', expertId, days?: 30, note?: string }
 * - { action: 'expire', expertId, note?: string }
 * - { action: 'run_cron' }
 */
export async function POST(request: Request) {
  try {
    const session = await getSession()
    if (!session || session.role !== 'admin') {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json()
    const action = String(body.action || '')
    const adminOid = toObjectId(session.userId)
    const now = new Date()

    if (action === 'run_cron') {
      const result = await processSubscriptionCycle({ now })
      return NextResponse.json({ success: true, result })
    }

    const expertId = body.expertId
    if (!expertId) {
      return NextResponse.json({ success: false, error: 'expertId is required' }, { status: 400 })
    }

    const expertOid = toObjectId(expertId)
    const [subsCol, expertsCol] = await Promise.all([
      getSubscriptionsCollection(),
      getExpertsCollection(),
    ])
    const [existingSub, expert] = await Promise.all([
      subsCol.findOne({ expertId: expertOid }),
      expertsCol.findOne({ _id: expertOid }),
    ])

    if (!expert) {
      return NextResponse.json({ success: false, error: 'Expert not found' }, { status: 404 })
    }

    if (action === 'grant_pro') {
      const days = Math.max(1, Math.min(365, Number(body.days) || 30))
      const baseDate =
        existingSub && hasProAccess(existingSub, now) && existingSub.currentPeriodEnd
          ? existingSub.currentPeriodEnd
          : now
      const periodEnd = new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000)
      const fromStatus = existingSub?.status ?? 'none'

      let subId: ObjectId
      if (existingSub?._id) {
        subId = existingSub._id
        await subsCol.updateOne(
          { _id: existingSub._id },
          {
            $set: {
              plan: 'pro',
              status: 'active',
              priceEGP: PRO_PRICE_EGP,
              currentPeriodStart: existingSub.currentPeriodStart || now,
              currentPeriodEnd: periodEnd,
              cancelAtPeriodEnd: false,
              failedAttempts: 0,
              updatedAt: now,
            },
            $unset: { nextRetryAt: '', graceEndsAt: '', canceledAt: '' },
          },
        )
      } else {
        subId = new ObjectId()
        await subsCol.insertOne({
          _id: subId,
          expertId: expertOid,
          userId: expert.userId || adminOid,
          plan: 'pro',
          status: 'active',
          priceEGP: PRO_PRICE_EGP,
          currentPeriodStart: now,
          currentPeriodEnd: nextPeriodEnd(now),
          cancelAtPeriodEnd: false,
          failedAttempts: 0,
          createdAt: now,
          updatedAt: now,
        })
      }

      await logSubscriptionEvent({
        expertId: expertOid,
        subscriptionId: subId,
        event: 'admin_override',
        actor: 'admin',
        actorId: adminOid,
        fromStatus,
        toStatus: 'active',
        message: `Admin granted/extended Pro by ${days} days${body.note ? ` (${body.note})` : ''}`,
        metadata: { days, periodEnd: periodEnd.toISOString(), note: body.note },
      })

      return NextResponse.json({ success: true })
    }

    if (action === 'expire') {
      if (!existingSub?._id) {
        return NextResponse.json({ success: false, error: 'No subscription found' }, { status: 404 })
      }
      const fromStatus = existingSub.status
      await subsCol.updateOne(
        { _id: existingSub._id },
        {
          $set: {
            plan: 'hobby',
            status: 'expired',
            currentPeriodEnd: now,
            cancelAtPeriodEnd: false,
            updatedAt: now,
          },
          $unset: { nextRetryAt: '', graceEndsAt: '', renewalLockUntil: '' },
        },
      )

      await logSubscriptionEvent({
        expertId: expertOid,
        subscriptionId: existingSub._id,
        event: 'admin_override',
        actor: 'admin',
        actorId: adminOid,
        fromStatus,
        toStatus: 'expired',
        message: `Admin manually expired Pro subscription to Hobby${body.note ? ` (${body.note})` : ''}`,
        metadata: { note: body.note },
      })

      return NextResponse.json({ success: true })
    }

    return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Admin action failed' },
      { status: 500 },
    )
  }
}
