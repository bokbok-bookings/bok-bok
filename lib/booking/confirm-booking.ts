import { ObjectId } from 'mongodb'
import {
  getBookingsCollection,
  getPaymentProcessesCollection,
  getServicesCollection,
  toObjectId,
  type BookingDoc,
} from '@/lib/db'
import { resolveExpertContact, getAppBaseUrl } from '@/lib/email/scheduler'
import { sendTransactionalEmail } from '@/lib/email/mailer'
import { getBookingRoleLinks } from '@/lib/booking/access'
import { renderBookingConfirmationEmail } from '@/lib/email/templates'
import { confirmBookingAndCreateCalendar } from '@/lib/google-calendar'
import { resolveFailureReason } from '@/lib/kashier'
import { notifyBookingConfirmed } from '@/lib/notifications/templates'

export interface ConfirmPaidBookingResult {
  success: boolean
  booking?: BookingDoc
  alreadyConfirmed?: boolean
  error?: string
}

/**
 * Idempotently confirms a paid booking:
 * 1. Sets paymentStatus: 'verified', status: 'confirmed'.
 * 2. Generates Google Calendar event & Google Meet link (for 1-on-1).
 * 3. Sends confirmation emails to Client and Expert.
 * 4. Updates PaymentProcess record.
 */
export async function confirmPaidBooking(
  referenceOrId: string,
  meta?: {
    sessionId?: string
    transactionId?: string
    responseMessage?: string
    notes?: string
    processedAt?: Date
  },
): Promise<ConfirmPaidBookingResult> {
  const bookingsCol = await getBookingsCollection()
  const paymentProcessesCol = await getPaymentProcessesCollection()

  let booking: BookingDoc | null = null
  if (ObjectId.isValid(referenceOrId) && referenceOrId.length === 24) {
    booking = await bookingsCol.findOne({ _id: toObjectId(referenceOrId) })
  }
  if (!booking) {
    booking = await bookingsCol.findOne({ reference: referenceOrId })
  }
  if (!booking && meta?.sessionId) {
    booking = await bookingsCol.findOne({ kashierSessionId: meta.sessionId })
  }

  if (!booking) {
    return { success: false, error: 'Booking not found' }
  }

  const now = new Date()
  const processedAt =
    meta?.processedAt instanceof Date && !Number.isNaN(meta.processedAt.getTime())
      ? meta.processedAt
      : now
  const bookingId = booking._id!
  const reference = booking.reference || referenceOrId

  const paymentProcessFilter = {
    $or: [
      { bookingReference: reference },
      { bookingId: bookingId.toString() },
      ...(meta?.sessionId ? [{ kashierSessionId: meta.sessionId }] : []),
      ...(booking.kashierSessionId ? [{ kashierSessionId: booking.kashierSessionId }] : []),
    ],
  }

  // If already confirmed, ensure Booking.processedAt & PaymentProcess are verified and return
  if (booking.paymentStatus === 'verified' && booking.status === 'confirmed') {
    const resolvedProcessedAt = booking.processedAt || booking.verifiedAt || processedAt
    if (!booking.processedAt) {
      await bookingsCol.updateOne(
        { _id: bookingId },
        { $set: { processedAt: resolvedProcessedAt, updatedAt: now } },
      )
    }
    await paymentProcessesCol.updateOne(
      paymentProcessFilter,
      {
        $set: {
          status: 'verified',
          verifiedAt: booking.verifiedAt || resolvedProcessedAt,
          processedAt: resolvedProcessedAt,
          ...(meta?.sessionId ? { kashierSessionId: meta.sessionId } : {}),
          ...(meta?.transactionId ? { kashierTransactionId: meta.transactionId } : {}),
          ...(meta?.responseMessage ? { kashierResponseMessage: meta.responseMessage } : {}),
        },
      },
    )
    return { success: true, booking, alreadyConfirmed: true }
  }

  // 1. Atomically transition booking & payment process from awaiting_payment/pending to verified/confirmed
  const updateDoc: Record<string, any> = {
    paymentStatus: 'verified',
    status: 'confirmed',
    verifiedAt: processedAt,
    processedAt,
    updatedAt: now,
    ...(meta?.sessionId ? { kashierSessionId: meta.sessionId } : {}),
    ...(meta?.transactionId ? { kashierTransactionId: meta.transactionId } : {}),
    ...(meta?.responseMessage ? { kashierResponseMessage: meta.responseMessage } : {}),
    ...(meta?.notes ? { adminNotes: meta.notes } : {}),
  }

  await bookingsCol.updateOne({ _id: bookingId }, { $set: updateDoc })

  await paymentProcessesCol.updateOne(
    paymentProcessFilter,
    {
      $set: {
        status: 'verified',
        verifiedAt: processedAt,
        processedAt,
        ...(meta?.sessionId ? { kashierSessionId: meta.sessionId } : {}),
        ...(meta?.transactionId ? { kashierTransactionId: meta.transactionId } : {}),
        ...(meta?.responseMessage ? { kashierResponseMessage: meta.responseMessage } : {}),
      },
    },
  )

  // 2. Google Calendar & Meet link creation (only for 1-on-1 consultations)
  let finalMeetLink = booking.googleMeetLink
  if (
    booking.deliveryMode !== 'IN_PERSON' &&
    booking.bookingType !== 'WORKSHOP' &&
    booking.bookingType !== 'WEBINAR' &&
    !finalMeetLink
  ) {
    try {
      const calBooking = await confirmBookingAndCreateCalendar(bookingId.toString())
      if (calBooking?.googleMeetLink) {
        finalMeetLink = calBooking.googleMeetLink
        updateDoc.googleMeetLink = calBooking.googleMeetLink
      }
      if (calBooking?.googleCalendarEventId) {
        updateDoc.googleCalendarEventId = calBooking.googleCalendarEventId
      }
      if (calBooking?.googleCalendarEventLink) {
        updateDoc.googleCalendarEventLink = calBooking.googleCalendarEventLink
      }
    } catch (calErr: any) {
      console.error('[Kashier Confirm] Google Calendar sync warning:', calErr?.message)
    }
  }

  // 3. Send confirmation emails to Client and Expert
  try {
    const baseUrl = getAppBaseUrl()
    const { expertName, expertEmail } = await resolveExpertContact(booking.expertId)
    const { clientPageUrl, expertPageUrl } = await getBookingRoleLinks(baseUrl, {
      ...booking,
      ...updateDoc,
    })

    const titleEn = booking.serviceTitle?.en || (typeof booking.serviceTitle === 'string' ? booking.serviceTitle : 'Expert Consultation')
    const serviceTitleStr = titleEn

    const updatedBooking = { ...booking, ...updateDoc, googleMeetLink: finalMeetLink }

    // Client email
    if (booking.clientEmail) {
      const clientEmailData = renderBookingConfirmationEmail({
        booking: updatedBooking,
        expertName,
        clientName: booking.clientName,
        serviceTitle: serviceTitleStr,
        rescheduleUrl: clientPageUrl,
        recipientRole: 'client',
      })
      await sendTransactionalEmail({
        bookingId,
        emailType: 'booking_confirmed',
        recipientEmail: booking.clientEmail,
        recipientName: booking.clientName,
        recipientRole: 'client',
        subject: clientEmailData.subject,
        html: clientEmailData.html,
        text: clientEmailData.text,
      }).catch((err) => console.error('[Kashier Confirm] Client email failed:', err))
    }

    // Expert email
    if (expertEmail) {
      const expertEmailData = renderBookingConfirmationEmail({
        booking: updatedBooking,
        expertName,
        clientName: booking.clientName,
        serviceTitle: serviceTitleStr,
        rescheduleUrl: expertPageUrl,
        recipientRole: 'expert',
      })
      await sendTransactionalEmail({
        bookingId,
        emailType: 'booking_confirmed',
        recipientEmail: expertEmail,
        recipientName: expertName,
        recipientRole: 'expert',
        subject: expertEmailData.subject,
        html: expertEmailData.html,
        text: expertEmailData.text,
      }).catch((err) => console.error('[Kashier Confirm] Expert email failed:', err))
    }

    // Push notifications to Client and Expert (non-blocking)
    await notifyBookingConfirmed({
      bookingId,
      reference,
      clientId: booking.clientId,
      clientEmail: booking.clientEmail,
      clientName: booking.clientName,
      expertId: booking.expertId,
      expertName,
      serviceTitleEn: booking.serviceTitle?.en || serviceTitleStr,
      serviceTitleAr: booking.serviceTitle?.ar,
      date: booking.date,
      time: booking.time,
    }).catch((err) => console.error('[Kashier Confirm] Push notification failed:', err))
  } catch (emailErr) {
    console.error('[Kashier Confirm] Email notification error:', emailErr)
  }

  const refreshedBooking = await bookingsCol.findOne({ _id: bookingId })
  return { success: true, booking: refreshedBooking || booking }
}

/**
 * Marks an unpaid/declined/cancelled booking as failed:
 * 1. Sets paymentStatus: 'failed', status: 'failed'.
 * 2. If it was a Workshop or Webinar, restores the seat count so others can book.
 * 3. Updates PaymentProcess collection.
 */
export async function failUnpaidBooking(
  referenceOrId: string,
  incomingReason?: string | null,
  meta?: {
    sessionId?: string
    transactionId?: string
  },
): Promise<{ success: boolean; finalReason: string }> {
  const bookingsCol = await getBookingsCollection()
  const paymentProcessesCol = await getPaymentProcessesCollection()

  let booking: BookingDoc | null = null
  if (ObjectId.isValid(referenceOrId) && referenceOrId.length === 24) {
    booking = await bookingsCol.findOne({ _id: toObjectId(referenceOrId) })
  }
  if (!booking) {
    booking = await bookingsCol.findOne({ reference: referenceOrId })
  }
  if (!booking && meta?.sessionId) {
    booking = await bookingsCol.findOne({ kashierSessionId: meta.sessionId })
  }

  if (!booking) {
    return { success: false, finalReason: incomingReason || 'NOT_FOUND' }
  }

  // Never fail an already-verified/confirmed booking
  if (booking.paymentStatus === 'verified' || booking.status === 'confirmed') {
    return { success: false, finalReason: 'ALREADY_CONFIRMED' }
  }

  const now = new Date()
  const finalReason = resolveFailureReason(incomingReason, booking.kashierResponseMessage)

  // 1. Update booking
  await bookingsCol.updateOne(
    { _id: booking._id },
    {
      $set: {
        paymentStatus: 'failed',
        status: 'failed',
        kashierResponseMessage: finalReason,
        processedAt: now,
        updatedAt: now,
        ...(meta?.sessionId ? { kashierSessionId: meta.sessionId } : {}),
        ...(meta?.transactionId ? { kashierTransactionId: meta.transactionId } : {}),
      },
    },
  )

  // 2. Release seat if Workshop or Webinar
  if (
    (booking.bookingType === 'WORKSHOP' || booking.bookingType === 'WEBINAR') &&
    booking.serviceId &&
    booking.registrationType === 'seat'
  ) {
    try {
      const servicesCol = await getServicesCollection()
      await servicesCol.updateOne(
        { _id: booking.serviceId, 'event.registeredCount': { $gt: 0 } },
        { $inc: { 'event.registeredCount': -1 } },
      )
    } catch (seatErr) {
      console.error('[Kashier Fail] Failed to release event seat count:', seatErr)
    }
  }

  // 3. Update payment process
  await paymentProcessesCol.updateOne(
    {
      $or: [
        ...(booking.reference ? [{ bookingReference: booking.reference }] : []),
        { bookingId: booking._id!.toString() },
        ...(meta?.sessionId ? [{ kashierSessionId: meta.sessionId }] : []),
        ...(booking.kashierSessionId ? [{ kashierSessionId: booking.kashierSessionId }] : []),
      ],
    },
    {
      $set: {
        status: 'failed',
        kashierResponseMessage: finalReason,
        processedAt: now,
        ...(meta?.sessionId ? { kashierSessionId: meta.sessionId } : {}),
        ...(meta?.transactionId ? { kashierTransactionId: meta.transactionId } : {}),
      },
    },
  )

  return { success: true, finalReason }
}
