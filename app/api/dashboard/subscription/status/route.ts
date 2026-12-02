import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { getSubscriptionInvoicesCollection, toObjectId } from '@/lib/db'
import {
  getPaymentSession,
  getPaymentSessionPayment,
  isPaymentSuccessful,
  isPaymentFailed,
} from '@/lib/kashier'
import {
  confirmSubscriptionPayment,
  failSubscriptionPayment,
} from '@/lib/subscriptions/webhook'

export const dynamic = 'force-dynamic'

/**
 * GET /api/dashboard/subscription/status?reference=SUB-...
 *
 * Polled by the in-page iframe checkout modal on /dashboard/billing so the modal
 * can close automatically the moment Kashier approves/authorizes the payment,
 * without requiring any browser redirect.
 */
export async function GET(request: Request) {
  try {
    const session = await getSession()
    if (!session || !session.expertId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const reference = searchParams.get('reference')?.trim()
    if (!reference) {
      return NextResponse.json({ success: false, error: 'reference is required' }, { status: 400 })
    }

    const invoicesCol = await getSubscriptionInvoicesCollection()
    const invoice = await invoicesCol.findOne({
      reference,
      expertId: toObjectId(session.expertId),
    })

    if (!invoice) {
      return NextResponse.json({ success: false, error: 'Invoice not found' }, { status: 404 })
    }

    if (invoice.status === 'paid' || invoice.status === 'failed') {
      return NextResponse.json({
        success: true,
        status: invoice.status,
        kind: invoice.kind,
      })
    }

    // Still pending — query Kashier directly to detect completion inside the iframe
    if (invoice.kashierSessionId) {
      const paymentDetails = await getPaymentSessionPayment(invoice.kashierSessionId)
      if (paymentDetails && isPaymentSuccessful(paymentDetails)) {
        await confirmSubscriptionPayment({
          orderRef: invoice.reference,
          sessionId: invoice.kashierSessionId,
          transactionId: paymentDetails.targetTransactionId || paymentDetails.transactionId,
          eventData: paymentDetails,
          actor: 'expert',
        })
        return NextResponse.json({
          success: true,
          status: 'paid',
          kind: invoice.kind,
        })
      }

      if (paymentDetails && isPaymentFailed(paymentDetails)) {
        await failSubscriptionPayment({
          orderRef: invoice.reference,
          sessionId: invoice.kashierSessionId,
          reason: paymentDetails.failureReason || paymentDetails.status || 'FAILED',
          actor: 'expert',
        })
        return NextResponse.json({
          success: true,
          status: 'failed',
          kind: invoice.kind,
        })
      }

      // Fallback check on session status
      try {
        const sessionDetails = await getPaymentSession(invoice.kashierSessionId)
        if (isPaymentSuccessful(sessionDetails)) {
          await confirmSubscriptionPayment({
            orderRef: invoice.reference,
            sessionId: invoice.kashierSessionId,
            transactionId: sessionDetails.transactionId,
            queriedSession: sessionDetails,
            actor: 'expert',
          })
          return NextResponse.json({
            success: true,
            status: 'paid',
            kind: invoice.kind,
          })
        }
        if (isPaymentFailed(sessionDetails)) {
          await failSubscriptionPayment({
            orderRef: invoice.reference,
            sessionId: invoice.kashierSessionId,
            reason: sessionDetails.declinedReason || sessionDetails.status || 'FAILED',
            actor: 'expert',
          })
          return NextResponse.json({
            success: true,
            status: 'failed',
            kind: invoice.kind,
          })
        }
      } catch {
        // Ignore transient session query errors while user is still entering card
      }
    }

    return NextResponse.json({
      success: true,
      status: 'pending',
      kind: invoice.kind,
    })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Status check failed' },
      { status: 500 },
    )
  }
}
