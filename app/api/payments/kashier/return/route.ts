import { NextRequest, NextResponse } from 'next/server'
import { getBookingsCollection } from '@/lib/db'
import {
  getPaymentSession,
  isPaymentSuccessful,
  isPaymentFailed,
} from '@/lib/kashier'
import { confirmPaidBooking, failUnpaidBooking } from '@/lib/booking/confirm-booking'
import { ensureBookingAccessTokens } from '@/lib/booking/access'

export const dynamic = 'force-dynamic'

function getRedirectBaseUrl(request: NextRequest): string {
  const forwardedHost = request.headers.get('x-forwarded-host')
  const forwardedProto = request.headers.get('x-forwarded-proto') || 'https'
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`
  }

  const host = request.headers.get('host')
  if (host) {
    const isLocal = host.includes('localhost') || host.includes('127.0.0.1')
    const proto = isLocal ? 'http' : (request.headers.get('x-forwarded-proto') || 'https')
    return `${proto}://${host}`
  }

  try {
    const parsedOrigin = new URL(request.url).origin
    if (parsedOrigin && !parsedOrigin.includes('undefined')) {
      return parsedOrigin
    }
  } catch {}

  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')
  }

  return 'http://localhost:3000'
}

/**
 * Handle Kashier Return (GET & POST).
 *
 * Kashier redirects the customer's browser here after checkout:
 * - If payment successful -> confirms booking and redirects to `/bookings/[id]?payment=success`
 * - If payment failed/cancelled -> fails booking, releases seat/slot, and redirects to `/bookings/[id]?payment=failed&reason=...`
 */
async function handleReturn(request: NextRequest) {
  const url = new URL(request.url)
  const locale = url.searchParams.get('locale') || 'en'
  const isAr = locale === 'ar'

  let ref =
    url.searchParams.get('ref') ||
    url.searchParams.get('order') ||
    url.searchParams.get('orderId') ||
    url.searchParams.get('merchantOrderId')

  let sessionId =
    url.searchParams.get('sessionId') ||
    url.searchParams.get('id') ||
    url.searchParams.get('session_id')

  let paymentStatus =
    url.searchParams.get('paymentStatus') ||
    url.searchParams.get('status')

  let transactionId =
    url.searchParams.get('transactionId') ||
    url.searchParams.get('kashierTxId')

  let failureReason =
    url.searchParams.get('failureReason') ||
    url.searchParams.get('declinedReason') ||
    url.searchParams.get('message') ||
    url.searchParams.get('error')

  // Handle POST form submission if returned via POST
  if (request.method === 'POST') {
    try {
      const contentType = request.headers.get('content-type') || ''
      if (
        contentType.includes('application/x-www-form-urlencoded') ||
        contentType.includes('multipart/form-data')
      ) {
        const formData = await request.formData()
        ref = (formData.get('ref') as string) || (formData.get('order') as string) || ref
        sessionId = (formData.get('sessionId') as string) || (formData.get('id') as string) || sessionId
        paymentStatus = (formData.get('paymentStatus') as string) || (formData.get('status') as string) || paymentStatus
        transactionId = (formData.get('transactionId') as string) || (formData.get('kashierTxId') as string) || transactionId
        failureReason = (formData.get('failureReason') as string) || (formData.get('declinedReason') as string) || failureReason
      } else if (contentType.includes('application/json')) {
        const json = await request.json()
        ref = json.ref || json.order || json.orderId || ref
        sessionId = json.sessionId || json.id || sessionId
        paymentStatus = json.paymentStatus || json.status || paymentStatus
        transactionId = json.transactionId || json.kashierTxId || transactionId
        failureReason = json.failureReason || json.declinedReason || json.message || failureReason
      }
    } catch (e) {
      console.warn('[Kashier Return] Could not parse POST body:', e)
    }
  }

  console.log('[Kashier Return] Received return hit:', {
    ref,
    sessionId,
    paymentStatus,
    transactionId,
    failureReason,
  })

  const bookingsCol = await getBookingsCollection()
  let booking = null

  if (ref) {
    booking = await bookingsCol.findOne({ reference: ref })
  }
  if (!booking && sessionId) {
    booking = await bookingsCol.findOne({ kashierSessionId: sessionId })
  }

  const baseUrl = getRedirectBaseUrl(request)
  const homePath = isAr ? '/ar' : ''

  if (!booking) {
    console.error('[Kashier Return] Booking not found for return:', { ref, sessionId })
    return NextResponse.redirect(`${baseUrl}${homePath}/explore?error=payment_not_found`, 303)
  }

  const activeSessionId = sessionId || booking.kashierSessionId
  const rawStatus = (paymentStatus || '').toUpperCase()
  let isSuccess = isPaymentSuccessful({ status: rawStatus, paymentStatus: rawStatus })
  let isExplicitFailure = isPaymentFailed({ status: rawStatus, paymentStatus: rawStatus })

  // Double-check with Kashier API if ambiguous
  if (!isSuccess && !isExplicitFailure && activeSessionId) {
    try {
      const sessionDetails = await getPaymentSession(activeSessionId)
      isSuccess = isPaymentSuccessful(sessionDetails)
      isExplicitFailure = isPaymentFailed(sessionDetails)
      if (!transactionId && sessionDetails.transactionId) {
        transactionId = sessionDetails.transactionId
      }
      if (sessionDetails.declinedReason) {
        failureReason = sessionDetails.declinedReason
      }
    } catch (apiErr) {
      console.warn('[Kashier Return] Failed to verify session directly with Kashier:', apiErr)
    }
  }

  const { clientToken } = await ensureBookingAccessTokens(booking)
  const bookingIdStr = booking._id!.toString()
  const bookingPagePath = isAr
    ? `/ar/bookings/${bookingIdStr}`
    : `/bookings/${bookingIdStr}`
  const tokenQuery = `token=${encodeURIComponent(clientToken)}`

  if (isSuccess) {
    await confirmPaidBooking(booking.reference || bookingIdStr, {
      sessionId: activeSessionId,
      transactionId: transactionId || undefined,
      responseMessage: paymentStatus || 'SUCCESS',
      processedAt: new Date(),
    })

    const targetUrl = `${baseUrl}${bookingPagePath}?${tokenQuery}&payment=success`
    return NextResponse.redirect(targetUrl, 303)
  } else {
    // Redirection on failure
    const incomingReason = failureReason || paymentStatus || 'FAILED'
    const { finalReason } = await failUnpaidBooking(
      booking.reference || bookingIdStr,
      incomingReason,
      {
        sessionId: activeSessionId,
        transactionId: transactionId || undefined,
      },
    )

    const encodedReason = encodeURIComponent(finalReason)
    const targetUrl = `${baseUrl}${bookingPagePath}?${tokenQuery}&payment=failed&reason=${encodedReason}`
    return NextResponse.redirect(targetUrl, 303)
  }
}

export async function GET(request: NextRequest) {
  return handleReturn(request)
}

export async function POST(request: NextRequest) {
  return handleReturn(request)
}
