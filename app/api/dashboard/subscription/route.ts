import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { toObjectId } from '@/lib/db'
import {
  getExpertSubscription,
  getExpertSubscriptionInvoices,
  getExpertSubscriptionLogs,
} from '@/lib/subscriptions/server'
import { summarizeSubscriptionForClient } from '@/lib/subscriptions/entitlements'

export const dynamic = 'force-dynamic'

/**
 * GET /api/dashboard/subscription
 * Returns the authenticated expert's subscription summary, invoice history, and audit logs.
 */
export async function GET(request: Request) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const targetExpertIdStr =
      session.role === 'admin' && searchParams.get('expertId')
        ? searchParams.get('expertId')
        : session.expertId

    if (!targetExpertIdStr) {
      return NextResponse.json({
        success: true,
        data: summarizeSubscriptionForClient(null),
        invoices: [],
        logs: [],
      })
    }

    const expertOid = toObjectId(targetExpertIdStr)
    const [sub, invoices, logs] = await Promise.all([
      getExpertSubscription(expertOid),
      getExpertSubscriptionInvoices(expertOid, 25),
      getExpertSubscriptionLogs(expertOid, 30),
    ])

    return NextResponse.json({
      success: true,
      data: summarizeSubscriptionForClient(sub),
      invoices: invoices.map((inv) => ({
        _id: inv._id?.toString(),
        reference: inv.reference,
        kind: inv.kind,
        amountEGP: inv.amountEGP,
        status: inv.status,
        attempt: inv.attempt,
        periodStart: inv.periodStart,
        periodEnd: inv.periodEnd,
        failureReason: inv.failureReason,
        paidAt: inv.paidAt,
        createdAt: inv.createdAt,
      })),
      logs: logs.map((log) => ({
        _id: log._id?.toString(),
        event: log.event,
        actor: log.actor,
        fromStatus: log.fromStatus,
        toStatus: log.toStatus,
        amountEGP: log.amountEGP,
        message: log.message,
        createdAt: log.createdAt,
      })),
    })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to load subscription' },
      { status: 500 },
    )
  }
}
