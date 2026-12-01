import { NextResponse } from 'next/server'
import { getSubscriptionInvoicesCollection } from '@/lib/db'
import { getPaymentSession, isPaymentSuccessful } from '@/lib/kashier'
import {
  confirmSubscriptionPayment,
  failSubscriptionPayment,
} from '@/lib/subscriptions/webhook'

export const dynamic = 'force-dynamic'

/**
 * GET /api/payments/kashier/subscription-return
 *
 * Browser return URL after completing Kashier hosted checkout for Pro subscription
 * or card update. Verifies status with Kashier and redirects to /dashboard/billing.
 */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const sp = url.searchParams

  const orderRef =
    sp.get('merchantOrderId') ||
    sp.get('order') ||
    sp.get('orderId') ||
    sp.get('orderReference') ||
    ''
  const sessionId = sp.get('sessionId') || sp.get('id') || ''
  const paymentStatus = sp.get('paymentStatus') || sp.get('status') || ''
  const transactionId = sp.get('transactionId') || ''
  const cardDataToken = sp.get('cardDataToken') || sp.get('cardToken') || ''
  const maskedCard = sp.get('maskedCard') || ''
  const cardBrand = sp.get('cardBrand') || ''

  const baseOrigin =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || url.origin

  try {
    const invoicesCol = await getSubscriptionInvoicesCollection()
    let invoice = orderRef ? await invoicesCol.findOne({ reference: orderRef }) : null
    if (!invoice && sessionId) {
      invoice = await invoicesCol.findOne({ kashierSessionId: sessionId })
    }

    const queryData: Record<string, any> = {
      paymentStatus,
      status: paymentStatus,
      transactionId,
      cardDataToken,
      maskedCard,
      cardBrand,
      merchantOrderId: orderRef,
    }

    let success = isPaymentSuccessful(queryData)
    let queriedSession: any = null

    const lookupSessionId = sessionId || invoice?.kashierSessionId
    if (lookupSessionId) {
      try {
        queriedSession = await getPaymentSession(lookupSessionId)
        if (isPaymentSuccessful(queriedSession)) {
          success = true
        }
      } catch (err) {
        console.warn('[Subscription Return] getPaymentSession warning:', err)
      }
    }

    if (success) {
      await confirmSubscriptionPayment({
        orderRef: orderRef || invoice?.reference,
        sessionId: lookupSessionId,
        transactionId: transactionId || queriedSession?.transactionId,
        eventData: queryData,
        queriedSession,
        actor: 'expert',
      })
      return NextResponse.redirect(`${baseOrigin}/dashboard/billing?checkout=success`)
    }

    await failSubscriptionPayment({
      orderRef: orderRef || invoice?.reference,
      sessionId: lookupSessionId,
      reason: paymentStatus || queriedSession?.declinedReason || 'FAILED',
      actor: 'expert',
    })
    return NextResponse.redirect(`${baseOrigin}/dashboard/billing?checkout=failed`)
  } catch (err) {
    console.error('[Subscription Return Error]:', err)
    return NextResponse.redirect(`${baseOrigin}/dashboard/billing?checkout=error`)
  }
}
