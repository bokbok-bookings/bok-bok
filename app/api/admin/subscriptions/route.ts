import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import { getSession } from '@/lib/auth/session'
import {
  getSubscriptionsCollection,
  getSubscriptionInvoicesCollection,
  getSubscriptionLogsCollection,
  getExpertsCollection,
  getUsersCollection,
  toObjectId,
  type SubscriptionPlan,
  type SubscriptionStatus,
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

const VALID_STATUSES = new Set<SubscriptionStatus>([
  'incomplete',
  'active',
  'canceled',
  'past_due',
  'expired',
])
const VALID_PLANS = new Set<SubscriptionPlan>(['hobby', 'pro'])

/**
 * GET /api/admin/subscriptions
 * - With `?expertId=<id>`: returns full subscription details, invoices, and audit logs for that expert.
 * - Without `?expertId`: returns all experts enriched with subscription summary, paid totals, and stats.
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
      const [subsCol, invoicesCol, logsCol, expertsCol, usersCol] = await Promise.all([
        getSubscriptionsCollection(),
        getSubscriptionInvoicesCollection(),
        getSubscriptionLogsCollection(),
        getExpertsCollection(),
        getUsersCollection(),
      ])

      const [sub, invoices, logs, expert] = await Promise.all([
        subsCol.findOne({ expertId: expertOid }),
        invoicesCol.find({ expertId: expertOid }).sort({ createdAt: -1 }).limit(100).toArray(),
        logsCol.find({ expertId: expertOid }).sort({ createdAt: -1 }).limit(100).toArray(),
        expertsCol.findOne({ _id: expertOid }, { projection: { name: 1, slug: 1, location: 1, userId: 1 } }),
      ])

      const user = expert?.userId
        ? await usersCol.findOne({ _id: expert.userId }, { projection: { email: 1 } })
        : null

      const now = new Date()
      const summary = summarizeSubscriptionForClient(sub, now)

      return NextResponse.json({
        success: true,
        detail: {
          expertId: expertOid.toString(),
          expertName: expert?.name || 'Unknown Expert',
          expertSlug: expert?.slug || '',
          expertEmail: user?.email || '',
          expertLocation: expert?.location || '',
          subscriptionId: sub?._id?.toString() || null,
          cancelReason: sub?.cancelReason || null,
          hasCardToken: Boolean(sub?.paymentMethod?.cardToken),
          hasAgreementId: Boolean(sub?.paymentMethod?.agreementId),
          createdAt: sub?.createdAt?.toISOString() || null,
          updatedAt: sub?.updatedAt?.toISOString() || null,
          ...summary,
        },
        invoices: invoices.map((inv) => ({
          _id: inv._id?.toString(),
          reference: inv.reference,
          kind: inv.kind,
          amountEGP: inv.amountEGP,
          status: inv.status,
          attempt: inv.attempt,
          periodStart: inv.periodStart,
          periodEnd: inv.periodEnd,
          kashierTransactionId: inv.kashierTransactionId || null,
          failureReason: inv.failureReason || null,
          paidAt: inv.paidAt || null,
          createdAt: inv.createdAt,
        })),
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

    const [subsCol, invoicesCol, expertsCol, usersCol] = await Promise.all([
      getSubscriptionsCollection(),
      getSubscriptionInvoicesCollection(),
      getExpertsCollection(),
      getUsersCollection(),
    ])

    const [subs, experts, paidAgg] = await Promise.all([
      subsCol.find({}).sort({ updatedAt: -1 }).toArray(),
      expertsCol
        .find({ isDeleted: { $ne: true } })
        .project({ name: 1, slug: 1, userId: 1, location: 1, status: 1 })
        .toArray(),
      invoicesCol
        .aggregate([
          { $match: { status: 'paid' } },
          {
            $group: {
              _id: '$expertId',
              totalPaidEGP: { $sum: '$amountEGP' },
              paidCount: { $sum: 1 },
            },
          },
        ])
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
    const paidMap = new Map(
      paidAgg.map((p: any) => [
        p._id.toString(),
        { totalPaidEGP: Number(p.totalPaidEGP || 0), paidCount: Number(p.paidCount || 0) },
      ]),
    )
    const now = new Date()

    const rows = experts.map((exp) => {
      const idStr = exp._id.toString()
      const sub = subMap.get(idStr) || null
      const user = exp.userId ? userMap.get(exp.userId.toString()) : null
      const paidInfo = paidMap.get(idStr) || { totalPaidEGP: 0, paidCount: 0 }
      const summary = summarizeSubscriptionForClient(sub, now)
      return {
        expertId: idStr,
        expertName: exp.name,
        expertSlug: exp.slug,
        expertLocation: exp.location || '',
        expertEmail: user?.email || '',
        subscriptionId: sub?._id?.toString() || null,
        hasCardToken: Boolean(sub?.paymentMethod?.cardToken),
        hasAgreementId: Boolean(sub?.paymentMethod?.agreementId),
        totalPaidEGP: paidInfo.totalPaidEGP,
        paidInvoicesCount: paidInfo.paidCount,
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
      mrrEGP: rows
        .filter((r) => r.status === 'active' && r.hasProAccess)
        .reduce((sum, r) => sum + (r.priceEGP || PRO_PRICE_EGP), 0),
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
 * - { action: 'update_subscription', expertId, plan?, status?, currentPeriodEnd?, currentPeriodStart?, priceEGP?, cancelAtPeriodEnd?, failedAttempts?, graceEndsAt?, note? }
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

    if (action === 'update_subscription') {
      const targetStatus: SubscriptionStatus = VALID_STATUSES.has(body.status)
        ? body.status
        : existingSub?.status || 'active'
      const targetPlan: SubscriptionPlan = VALID_PLANS.has(body.plan)
        ? body.plan
        : targetStatus === 'expired'
          ? 'hobby'
          : 'pro'

      let targetEnd: Date = existingSub?.currentPeriodEnd || nextPeriodEnd(now)
      if (body.currentPeriodEnd) {
        const parsed = new Date(body.currentPeriodEnd)
        if (Number.isNaN(parsed.getTime())) {
          return NextResponse.json({ success: false, error: 'Invalid currentPeriodEnd date' }, { status: 400 })
        }
        targetEnd = parsed
      }

      let targetStart: Date = existingSub?.currentPeriodStart || now
      if (body.currentPeriodStart) {
        const parsed = new Date(body.currentPeriodStart)
        if (!Number.isNaN(parsed.getTime())) {
          targetStart = parsed
        }
      }

      const targetPrice =
        typeof body.priceEGP === 'number' && Number.isFinite(body.priceEGP) && body.priceEGP >= 0
          ? Math.round(body.priceEGP * 100) / 100
          : existingSub?.priceEGP ?? PRO_PRICE_EGP

      const targetCancelAtEnd =
        typeof body.cancelAtPeriodEnd === 'boolean'
          ? body.cancelAtPeriodEnd
          : targetStatus === 'canceled'

      const targetFailedAttempts =
        typeof body.failedAttempts === 'number' && Number.isFinite(body.failedAttempts)
          ? Math.max(0, Math.floor(body.failedAttempts))
          : existingSub?.failedAttempts ?? 0

      let targetGraceEndsAt: Date | null | undefined = undefined
      if (body.graceEndsAt === null || body.graceEndsAt === '') {
        targetGraceEndsAt = null
      } else if (body.graceEndsAt) {
        const parsed = new Date(body.graceEndsAt)
        if (!Number.isNaN(parsed.getTime())) {
          targetGraceEndsAt = parsed
        }
      }

      const fromStatus = existingSub?.status ?? 'none'
      const setFields: Record<string, any> = {
        plan: targetPlan,
        status: targetStatus,
        priceEGP: targetPrice,
        currentPeriodStart: targetStart,
        currentPeriodEnd: targetEnd,
        cancelAtPeriodEnd: targetCancelAtEnd,
        failedAttempts: targetFailedAttempts,
        updatedAt: now,
      }
      const unsetFields: Record<string, ''> = {}

      if (targetStatus === 'active') {
        unsetFields.nextRetryAt = ''
        unsetFields.renewalLockUntil = ''
        if (!targetCancelAtEnd) {
          unsetFields.canceledAt = ''
          unsetFields.cancelReason = ''
        }
      }
      if (targetGraceEndsAt === null) {
        unsetFields.graceEndsAt = ''
      } else if (targetGraceEndsAt instanceof Date) {
        setFields.graceEndsAt = targetGraceEndsAt
      }

      let subId: ObjectId
      if (existingSub?._id) {
        subId = existingSub._id
        await subsCol.updateOne(
          { _id: existingSub._id },
          {
            $set: setFields,
            ...(Object.keys(unsetFields).length > 0 ? { $unset: unsetFields } : {}),
          },
        )
      } else {
        subId = new ObjectId()
        await subsCol.insertOne({
          _id: subId,
          expertId: expertOid,
          userId: expert.userId || adminOid,
          plan: targetPlan,
          status: targetStatus,
          priceEGP: targetPrice,
          currentPeriodStart: targetStart,
          currentPeriodEnd: targetEnd,
          cancelAtPeriodEnd: targetCancelAtEnd,
          failedAttempts: targetFailedAttempts,
          ...(targetGraceEndsAt instanceof Date ? { graceEndsAt: targetGraceEndsAt } : {}),
          createdAt: now,
          updatedAt: now,
        })
      }

      const note = typeof body.note === 'string' && body.note.trim() ? ` — Note: ${body.note.trim()}` : ''
      await logSubscriptionEvent({
        expertId: expertOid,
        subscriptionId: subId,
        event: 'admin_override',
        actor: 'admin',
        actorId: adminOid,
        fromStatus,
        toStatus: targetStatus,
        amountEGP: targetPrice,
        message: `Admin updated subscription: ${targetPlan.toUpperCase()} (${targetStatus}), ends ${targetEnd.toISOString().slice(0, 16).replace('T', ' ')} UTC, price EGP ${targetPrice}${note}`,
        metadata: {
          plan: targetPlan,
          status: targetStatus,
          currentPeriodEnd: targetEnd.toISOString(),
          priceEGP: targetPrice,
          cancelAtPeriodEnd: targetCancelAtEnd,
          note: body.note || undefined,
        },
      })

      return NextResponse.json({ success: true })
    }

    if (action === 'grant_pro') {
      const days = Math.max(1, Math.min(3650, Number(body.days) || 30))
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
              priceEGP: existingSub.priceEGP || PRO_PRICE_EGP,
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
          currentPeriodEnd: periodEnd,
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
        message: `Admin granted/extended Pro by ${days} days (ends ${periodEnd.toISOString().slice(0, 10)})${body.note ? ` — ${body.note}` : ''}`,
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
