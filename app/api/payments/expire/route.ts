import { NextRequest, NextResponse } from 'next/server'
import { getBookingsCollection } from '@/lib/db'
import { getPaymentSession, isPaymentFailed, isPaymentSuccessful } from '@/lib/kashier'
import { confirmPaidBooking, failUnpaidBooking } from '@/lib/booking/confirm-booking'

export const dynamic = 'force-dynamic'

/**
 * GET/POST /api/payments/expire
 *
 * Cleanup routine & Cron Job:
 * 1. Checks awaiting_payment bookings created >5m ago against Kashier API.
 * 2. Marks card bookings abandoned after >30m as failed and releases workshop seats / calendar slots.
 */
export async function GET(request: NextRequest) {
  return handleExpire(request)
}

export async function POST(request: NextRequest) {
  return handleExpire(request)
}

async function handleExpire(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret && process.env.NODE_ENV === 'production') {
    const authHeader = request.headers.get('authorization')
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
  }

  try {
    const now = new Date()
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000)
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000)

    const bookingsCol = await getBookingsCollection()

    // 1. Check recent awaiting_payment bookings (5m to 30m ago) with active kashier session
    const recentCardBookings = await bookingsCol
      .find({
        paymentMethod: 'kashier',
        paymentStatus: 'awaiting_payment',
        kashierSessionId: { $exists: true, $ne: '' },
        createdAt: { $lt: fiveMinutesAgo, $gte: thirtyMinutesAgo },
      })
      .limit(20)
      .toArray()

    for (const b of recentCardBookings) {
      if (!b.kashierSessionId) continue
      try {
        const session = await getPaymentSession(b.kashierSessionId)
        if (isPaymentFailed(session) || (session.expireAt && new Date(session.expireAt as string) < now)) {
          const reason = session.declinedReason || session.status || 'EXPIRED'
          await failUnpaidBooking(b.reference || b._id!.toString(), reason, {
            sessionId: b.kashierSessionId,
          })
        } else if (isPaymentSuccessful(session)) {
          await confirmPaidBooking(b.reference || b._id!.toString(), {
            sessionId: b.kashierSessionId,
            responseMessage: session.status || 'SUCCESS',
          })
        }
      } catch {
        // Continue
      }
    }

    // 2. Expire all stale awaiting_payment bookings older than 30 minutes
    const staleBookings = await bookingsCol
      .find({
        paymentMethod: 'kashier',
        paymentStatus: 'awaiting_payment',
        createdAt: { $lt: thirtyMinutesAgo },
      })
      .toArray()

    for (const b of staleBookings) {
      await failUnpaidBooking(b.reference || b._id!.toString(), 'EXPIRED', {
        sessionId: b.kashierSessionId,
      })
    }

    return NextResponse.json({
      success: true,
      processedRecent: recentCardBookings.length,
      expiredStale: staleBookings.length,
    })
  } catch (err: any) {
    console.error('[Kashier Expire Cron Error]:', err)
    return NextResponse.json({ success: false, error: err?.message }, { status: 500 })
  }
}
