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
  const orderId = sp.get('orderId') || ''
  const embed = sp.get('embed') === '1'
  const kind = sp.get('kind') || 'initial'

  const baseOrigin =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || url.origin

  const respondOutcome = (outcome: 'success' | 'failed' | 'error') => {
    const redirectUrl = `${baseOrigin}/dashboard/billing?checkout=${outcome}&kind=${encodeURIComponent(kind)}`
    if (embed) {
      const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>BokBok Billing</title></head>
<body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;color:#142D4E;background:#F8FAFC;">
  <div style="text-align:center;padding:24px;">
    <p style="font-weight:700;font-size:15px;">${outcome === 'success' ? 'Done! Updating your billing...' : 'Payment was not completed.'}</p>
  </div>
  <script>
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'BOKBOK_SUBSCRIPTION_CHECKOUT_DONE', status: '${outcome}', kind: '${kind.replace(/[^a-z_]/gi, '')}' }, '*');
      } else {
        window.location.href = ${JSON.stringify(redirectUrl)};
      }
    } catch (e) {
      window.location.href = ${JSON.stringify(redirectUrl)};
    }
  </script>
</body>
</html>`
      return new NextResponse(html, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    }
    return NextResponse.redirect(redirectUrl)
  }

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
      orderId,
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
      return respondOutcome('success')
    }

    await failSubscriptionPayment({
      orderRef: orderRef || invoice?.reference,
      sessionId: lookupSessionId,
      reason: paymentStatus || queriedSession?.declinedReason || 'FAILED',
      actor: 'expert',
    })
    return respondOutcome('failed')
  } catch (err) {
    console.error('[Subscription Return Error]:', err)
    return respondOutcome('error')
  }
}
