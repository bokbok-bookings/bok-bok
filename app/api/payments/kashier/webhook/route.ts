import { NextResponse } from 'next/server'
import { getBookingsCollection } from '@/lib/db'
import {
  isPaymentSuccessful,
  isPaymentFailed,
  getPaymentSession,
  verifyKashierWebhookSignature,
} from '@/lib/kashier'
import { confirmPaidBooking, failUnpaidBooking } from '@/lib/booking/confirm-booking'
import { isSubscriptionOrderRef } from '@/lib/subscriptions/entitlements'
import { handleSubscriptionWebhook } from '@/lib/subscriptions/webhook'

export const dynamic = 'force-dynamic'

/**
 * POST /api/payments/kashier/webhook
 *
 * Asynchronous server-to-server webhook notification from Kashier:
 * - On success -> confirms booking, generates calendar event, and notifies both parties.
 * - On failure/expiry/cancellation -> marks booking failed and releases workshop seats / availability.
 */
export async function POST(request: Request) {
  try {
    const rawBody = await request.text()

    // Verify Kashier cryptographic signature when present
    const signatureHeader = request.headers.get('x-kashier-signature')
    if (signatureHeader) {
      const sigCheck = verifyKashierWebhookSignature(rawBody, signatureHeader)
      if (!sigCheck.valid) {
        console.warn('[Kashier Webhook] Invalid signature:', sigCheck.reason)
        return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 })
      }
    }

    let payload: Record<string, any> = {}

    try {
      payload = JSON.parse(rawBody)
    } catch {
      console.warn('[Kashier Webhook] Non-JSON payload received:', rawBody)
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
    }

    console.log('[Kashier Webhook] Received payload:', JSON.stringify(payload))

    const eventData = payload.data || payload

    const orderRef =
      eventData.order ||
      eventData.merchantOrderId ||
      eventData.orderId ||
      eventData.orderReference ||
      payload.order ||
      payload.merchantOrderId ||
      payload.orderId

    const sessionId =
      eventData.sessionId ||
      eventData._id ||
      eventData.id ||
      payload.sessionId ||
      payload._id ||
      payload.id

    const transactionId =
      eventData.transactionId ||
      eventData.kashierTxId ||
      eventData.kashierOrderId ||
      payload.transactionId

    const rawProcessedDate =
      eventData.processedAt ||
      eventData.paidAt ||
      eventData.updatedAt ||
      eventData.createdAt ||
      payload.timestamp
    const parsedProcessedAt = rawProcessedDate ? new Date(rawProcessedDate) : new Date()
    const processedAt = !Number.isNaN(parsedProcessedAt.getTime()) ? parsedProcessedAt : new Date()

    if (!orderRef && !sessionId) {
      console.error('[Kashier Webhook] Missing order reference and sessionId')
      return NextResponse.json({ error: 'Missing identifiers' }, { status: 400 })
    }

    // Route subscription payments (`SUB-...`) to the subscription webhook handler
    if (isSubscriptionOrderRef(orderRef)) {
      const subResult = await handleSubscriptionWebhook(payload)
      return NextResponse.json({ received: true, kind: 'subscription', ...subResult }, { status: 200 })
    }

    const bookingsCol = await getBookingsCollection()
    let booking = null

    if (orderRef) {
      booking = await bookingsCol.findOne({ reference: orderRef })
    }
    if (!booking && sessionId) {
      booking = await bookingsCol.findOne({ kashierSessionId: sessionId })
    }

    if (!booking) {
      console.warn('[Kashier Webhook] Booking not found for:', { orderRef, sessionId })
      return NextResponse.json({ received: true, note: 'booking_not_found' }, { status: 200 })
    }

    const eventName = String(payload.event || eventData.event || '').toLowerCase()
    const isExplicitExpiry = eventName.includes('expire')
    const isExplicitCancel = eventName.includes('cancel')
    const isExplicitAbandon = eventName.includes('abandon')

    let success =
      !isExplicitExpiry &&
      !isExplicitCancel &&
      !isExplicitAbandon &&
      (isPaymentSuccessful(eventData) || isPaymentSuccessful(payload))

    let queriedSession: any = null
    if (
      !success &&
      !isExplicitExpiry &&
      !isExplicitCancel &&
      !isExplicitAbandon &&
      (sessionId || booking.kashierSessionId)
    ) {
      try {
        queriedSession = await getPaymentSession(sessionId || booking.kashierSessionId)
        success = isPaymentSuccessful(queriedSession)
      } catch (err) {
        console.warn('[Kashier Webhook] Query session fallback error:', err)
      }
    }

    let eventReason: string | null = null
    if (isExplicitExpiry) {
      eventReason = 'EXPIRED'
    } else if (isExplicitCancel) {
      eventReason = 'CANCELLED'
    } else if (isExplicitAbandon) {
      eventReason = 'ABANDONED'
    }

    const incomingFailureMsg =
      eventData.failureReason ||
      eventData.declinedReason ||
      queriedSession?.failureReason ||
      queriedSession?.declinedReason ||
      eventReason ||
      eventData.message ||
      eventData.status ||
      eventData.paymentStatus ||
      queriedSession?.status ||
      queriedSession?.paymentStatus ||
      'FAILED'

    if (success) {
      await confirmPaidBooking(booking.reference || booking._id!.toString(), {
        sessionId: sessionId || booking.kashierSessionId,
        transactionId: transactionId || queriedSession?.transactionId,
        responseMessage: eventData.paymentStatus || eventData.status || queriedSession?.status || 'SUCCESS',
        processedAt,
      })
    } else {
      await failUnpaidBooking(
        booking.reference || booking._id!.toString(),
        incomingFailureMsg,
        {
          sessionId: sessionId || booking.kashierSessionId,
          transactionId,
        },
      )
    }

    return NextResponse.json({ received: true, success }, { status: 200 })
  } catch (error: any) {
    console.error('[Kashier Webhook Error]:', error)
    return NextResponse.json({ received: true, error: error.message }, { status: 200 })
  }
}
