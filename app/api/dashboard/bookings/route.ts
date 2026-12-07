import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import {
  getBookingsCollection,
  getExpertsCollection,
  getPaymentProcessesCollection,
  getServicesCollection,
  toObjectId,
} from '@/lib/db'
import {
  isValidExternalBookingSource,
  roundMoney,
} from '@/lib/services/commission'
import { getSession } from '@/lib/auth/session'
import {
  resolveExpertContact,
  getAppBaseUrl,
  computeSessionBounds,
  getCurrentDateInTimezone,
} from '@/lib/email/scheduler'
import { sendTransactionalEmail } from '@/lib/email/mailer'
import {
  notifyBookingConfirmed,
  notifyBookingUpdate,
  notifyBookingCancelled,
} from '@/lib/notifications/templates'
import { getBookingRoleLinks } from '@/lib/booking/access'
import {
  renderBookingConfirmationEmail,
  renderBeforeSessionReminderEmail,
  renderMeetLinkUpdatedEmail,
  renderEventWaitlistPromotedEmail,
  renderRefundProcessedEmail,
} from '@/lib/email/templates'
import {
  confirmBookingAndCreateCalendar,
  deleteCalendarEvent,
  getGoogleCalendarConnectionStatus,
  syncMissingMeetLinksForConfirmedBookings,
} from '@/lib/google-calendar'

export const dynamic = 'force-dynamic'

function isValidHttpsUrl(raw?: string): boolean {
  if (!raw) return false
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

async function decrementEventRegisteredCount(serviceId: any) {
  if (!serviceId) return
  try {
    const sId = toObjectId(serviceId)
    const servicesCol = await getServicesCollection()
    await servicesCol.updateOne(
      {
        _id: sId,
        bookingType: { $in: ['WORKSHOP', 'WEBINAR'] },
        'event.registeredCount': { $gt: 0 },
      },
      {
        $inc: { 'event.registeredCount': -1 },
      }
    )
  } catch (err) {
    console.error('[Event Seat Decrement Failed]:', err)
  }
}

async function incrementEventRegisteredCount(serviceId: any) {
  if (!serviceId) return
  try {
    const sId = toObjectId(serviceId)
    const servicesCol = await getServicesCollection()
    await servicesCol.updateOne(
      {
        _id: sId,
        bookingType: { $in: ['WORKSHOP', 'WEBINAR'] },
      },
      {
        $inc: { 'event.registeredCount': 1 },
      }
    )
  } catch (err) {
    console.error('[Event Seat Increment Failed]:', err)
  }
}

async function resolveAuth(request: Request) {
  const session = await getSession()
  if (!session) {
    return { error: 'Unauthorized: Please log in', status: 401, expertId: null, session: null }
  }

  const { searchParams } = new URL(request.url)
  const queryExpertId = searchParams.get('expertId')

  if (session.role === 'admin') {
    if (queryExpertId) {
      return { error: null, status: 200, expertId: toObjectId(queryExpertId), session }
    }
    return { error: null, status: 200, expertId: null, session }
  }

  if (session.role === 'expert') {
    if (!session.expertId) {
      return {
        error: 'No expert profile associated with this account',
        status: 403,
        expertId: null,
        session: null,
      }
    }
    return { error: null, status: 200, expertId: toObjectId(session.expertId), session }
  }

  return { error: 'Access denied', status: 403, expertId: null, session: null }
}

// GET: List bookings with optional status filter (and optional Google Calendar connection status for admins)
export async function GET(request: Request) {
  try {
    const auth = await resolveAuth(request)
    if (auth.error || !auth.session) {
      return NextResponse.json(
        { success: false, error: auth.error || 'Unauthorized' },
        { status: auth.status },
      )
    }

    const { searchParams } = new URL(request.url)
    const statusParam = searchParams.get('status')
    const serviceIdParam = searchParams.get('serviceId')
    const includeCalendarStatus = searchParams.get('includeCalendarStatus') === 'true'
    const refreshCalendarStatus = searchParams.get('refreshCalendarStatus') === 'true'
    const limit = Math.min(Math.max(Number(searchParams.get('limit')) || 50, 1), 200)

    const bookingsCol = await getBookingsCollection()
    const filter: any = {}

    if (auth.expertId) {
      filter.expertId = auth.expertId
    }

    if (serviceIdParam && ObjectId.isValid(serviceIdParam)) {
      filter.serviceId = toObjectId(serviceIdParam)
    }

    if (statusParam === 'awaiting_verification' || statusParam === 'pending') {
      filter.status = { $in: ['awaiting_verification', 'pending', 'awaiting_payment'] }
    } else if (statusParam === 'refund_requests') {
      filter.status = 'cancelled'
      filter['cancellation.refundStatus'] = 'pending_admin'
    } else if (statusParam && statusParam !== 'all') {
      filter.status = statusParam
    }

    const docs = await bookingsCol.find(filter).sort({ createdAt: -1 }).limit(limit).toArray()

    const formatted = docs.map((b) => ({
      ...b,
      _id: b._id.toString(),
      expertId: b.expertId?.toString() || '',
      serviceId: b.serviceId?.toString() || '',
      googleMeetLink: b.googleMeetLink || '',
      googleCalendarEventLink: b.googleCalendarEventLink || '',
      googleCalendarEventId: b.googleCalendarEventId || '',
      googleMeetError: b.googleMeetError || '',
    }))

    let calendarStatus = undefined
    if (includeCalendarStatus && auth.session.role === 'admin') {
      try {
        calendarStatus = await getGoogleCalendarConnectionStatus(refreshCalendarStatus)
      } catch (calErr: any) {
        console.error('[Google Calendar Status Check Failed]:', calErr?.message)
        calendarStatus = {
          state: 'not_connected',
          message: calErr?.message || 'Google Calendar connection check failed',
        }
      }
    }

    return NextResponse.json(
      {
        success: true,
        data: formatted,
        ...(calendarStatus ? { calendarStatus } : {}),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch bookings' },
      { status: 500 },
    )
  }
}

// POST: Log an external / off-platform session (0% Bok Bok fee; 100% counted in expert's analytics)
export async function POST(request: Request) {
  try {
    const auth = await resolveAuth(request)
    if (auth.error || !auth.session) {
      return NextResponse.json(
        { success: false, error: auth.error || 'Unauthorized' },
        { status: auth.status },
      )
    }

    const body = await request.json()
    const targetExpertId =
      auth.expertId ||
      (auth.session.role === 'admin' && body.expertId && ObjectId.isValid(body.expertId)
        ? toObjectId(body.expertId)
        : null)

    if (!targetExpertId) {
      return NextResponse.json(
        { success: false, error: 'An expert profile is required to log an external session.' },
        { status: 400 },
      )
    }

    const clientName = String(body.clientName || '').trim()
    const clientEmail = String(body.clientEmail || '').trim().toLowerCase()
    const clientPhone = String(body.clientPhone || '').trim()
    const date = String(body.date || '').trim()
    const time = String(body.time || '').trim()
    const durationMinutes = Math.min(Math.max(Number(body.durationMinutes) || 45, 10), 480)
    const amount = Number(body.amount)
    const currency = String(body.currency || 'EGP').trim().toUpperCase() || 'EGP'
    const externalSource = body.externalSource
    const externalSourceLabel = String(body.externalSourceLabel || '').trim().slice(0, 80)
    const notes = String(body.notes || '').trim().slice(0, 500)
    const deliveryMode = body.deliveryMode === 'IN_PERSON' ? 'IN_PERSON' : 'ONLINE'

    if (!clientName) {
      return NextResponse.json(
        { success: false, error: 'Client name is required.' },
        { status: 400 },
      )
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
      return NextResponse.json(
        { success: false, error: 'Valid date (YYYY-MM-DD) and time (HH:mm) are required.' },
        { status: 400 },
      )
    }
    if (!Number.isFinite(amount) || amount < 0) {
      return NextResponse.json(
        { success: false, error: 'Amount must be a valid non-negative number.' },
        { status: 400 },
      )
    }
    if (!isValidExternalBookingSource(externalSource)) {
      return NextResponse.json(
        { success: false, error: 'Please select where this session was booked from.' },
        { status: 400 },
      )
    }

    const [bookingsCol, servicesCol, expertsCol] = await Promise.all([
      getBookingsCollection(),
      getServicesCollection(),
      getExpertsCollection(),
    ])

    const expertDoc = await expertsCol.findOne({ _id: targetExpertId })
    let serviceObjId: ObjectId | undefined = undefined
    let serviceTitle = {
      en: String(body.serviceTitle || '').trim() || 'External Session',
      ar: String(body.serviceTitle || '').trim() || 'جلسة خارجية',
    }

    if (body.serviceId && ObjectId.isValid(body.serviceId)) {
      const srv = await servicesCol.findOne({
        _id: toObjectId(body.serviceId),
        expertId: targetExpertId,
      })
      if (srv) {
        serviceObjId = srv._id
        serviceTitle = {
          en: srv.title?.en || srv.title?.ar || serviceTitle.en,
          ar: srv.title?.ar || srv.title?.en || serviceTitle.ar,
        }
      }
    }

    const now = new Date()
    const timezone = 'Africa/Cairo'
    const bounds = computeSessionBounds(date, time, durationMinutes, timezone)
    const reference = `EXT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
    const roundedAmount = roundMoney(amount)
    const exchangeRate =
      currency !== 'EGP' && Number(body.exchangeRate) > 0 ? Number(body.exchangeRate) : 1
    const grossAmountEGP = roundMoney(roundedAmount * exchangeRate)

    const newBooking: any = {
      reference,
      expertId: targetExpertId,
      expertSlug: expertDoc?.slug || '',
      ...(serviceObjId ? { serviceId: serviceObjId } : {}),
      serviceTitle,
      bookingType: 'APPOINTMENT',
      clientName,
      clientEmail,
      ...(clientPhone ? { clientPhone } : {}),
      date,
      time,
      durationMinutes,
      amount: roundedAmount,
      currency,
      chargedAmountEGP: grossAmountEGP,
      exchangeRate,
      status: 'confirmed',
      deliveryMode,
      timezone,
      sessionStartAt: bounds.sessionStartAt,
      sessionEndAt: bounds.sessionEndAt,
      paymentMethod: 'external',
      isExternalBooking: true,
      externalSource,
      ...(externalSourceLabel ? { externalSourceLabel } : {}),
      paymentStatus: 'verified',
      acquisitionSource: 'expert_referral',
      commission: {
        acquisitionSource: 'expert_referral',
        appliedPercent: 0,
        expertReferralPercent: 0,
        platformPercent: 0,
        grossAmount: roundedAmount,
        platformFeeAmount: 0,
        expertNetAmount: roundedAmount,
        referralSavingsAmount: 0,
        currency,
        grossAmountEGP,
        platformFeeAmountEGP: 0,
        expertNetAmountEGP: grossAmountEGP,
        referralSavingsAmountEGP: 0,
        computedAt: now.toISOString(),
      },
      ...(notes ? { adminNotes: notes } : {}),
      verifiedBy: new ObjectId(auth.session.userId),
      verifiedAt: now,
      processedAt: now,
      createdAt: now,
      updatedAt: now,
    }

    const inserted = await bookingsCol.insertOne(newBooking)

    return NextResponse.json({
      success: true,
      data: {
        ...newBooking,
        _id: inserted.insertedId.toString(),
        expertId: targetExpertId.toString(),
        serviceId: serviceObjId?.toString() || '',
      },
      message: 'External session logged successfully (0% platform fee).',
    })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to log external session.' },
      { status: 500 },
    )
  }
}

// PATCH: Approve / Decline / Cancel booking, or Generate / Update / Sync Google Meet link(s)
export async function PATCH(request: Request) {
  try {
    const auth = await resolveAuth(request)
    if (auth.error || !auth.session) {
      return NextResponse.json(
        { success: false, error: auth.error || 'Unauthorized' },
        { status: auth.status },
      )
    }

    const body = await request.json()
    const { id, action, adminNotes, googleMeetLink, forceRecreate } = body

    // Bulk action for admins: generate missing Google Meet links for all confirmed upcoming/today bookings
    if (action === 'sync_all_missing_meet') {
      if (auth.session.role !== 'admin') {
        return NextResponse.json(
          { success: false, error: 'Only administrators can run bulk Google Meet sync.' },
          { status: 403 },
        )
      }
      const syncResult = await syncMissingMeetLinksForConfirmedBookings()
      if (syncResult.syncedCount === 0 && syncResult.failedCount > 0) {
        return NextResponse.json(
          {
            success: false,
            error:
              syncResult.errors[0] ||
              'Failed to generate Google Meet links. Please check Google Calendar connection.',
            syncResult,
          },
          { status: 502 },
        )
      }
      return NextResponse.json({
        success: true,
        message:
          syncResult.syncedCount > 0
            ? `Generated Google Meet links for ${syncResult.syncedCount} confirmed booking(s): ${syncResult.syncedReferences.join(', ')}`
            : 'All upcoming confirmed bookings already have Google Meet links.',
        syncResult,
      })
    }

    if (!id || !action) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Booking ID and action (approve | reject | cancel | generate_meet | update_meet_link) are required',
        },
        { status: 400 },
      )
    }

    const bookingObjId = toObjectId(id)
    const bookingsCol = await getBookingsCollection()

    const filter: any = { _id: bookingObjId }
    if (auth.session.role !== 'admin' && auth.expertId) {
      filter.expertId = auth.expertId
    }

    const existing = await bookingsCol.findOne(filter)
    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'Booking not found or unauthorized' },
        { status: 404 },
      )
    }

    const now = new Date()
    const baseUrl = getAppBaseUrl()
    const { expertName, expertEmail } = await resolveExpertContact(existing.expertId)
    const serviceTitle =
      existing.serviceTitle?.en || existing.serviceTitle?.ar || 'Consultation Session'

    const {
      clientPageUrl,
      expertPageUrl,
      clientJoinUrl,
      expertJoinUrl,
    } = await getBookingRoleLinks(baseUrl, existing)

    const rescheduleUrl = clientPageUrl

    // Generate / Retry Google Meet link via Google Calendar OAuth for an already-confirmed booking
    if (action === 'generate_meet') {
      if (existing.status !== 'confirmed') {
        return NextResponse.json(
          {
            success: false,
            error: 'Booking must be confirmed before generating a Google Meet link.',
          },
          { status: 400 },
        )
      }

      try {
        const updated = await confirmBookingAndCreateCalendar(bookingObjId.toString(), {
          forceRecreate: Boolean(forceRecreate),
        })

        if (updated.googleMeetLink) {
          try {
            const clientEmailData = renderMeetLinkUpdatedEmail({
              booking: updated,
              expertName,
              clientName: existing.clientName,
              serviceTitle,
              meetLink: updated.googleMeetLink,
              rescheduleUrl,
              recipientRole: 'client',
            })
            await sendTransactionalEmail({
              bookingId: existing._id,
              emailType: 'meet_link_updated',
              recipientEmail: existing.clientEmail,
              recipientName: existing.clientName,
              recipientRole: 'client',
              subject: clientEmailData.subject,
              html: clientEmailData.html,
              text: clientEmailData.text,
            })

            if (expertEmail) {
              const expertEmailData = renderMeetLinkUpdatedEmail({
                booking: updated,
                expertName,
                clientName: existing.clientName,
                serviceTitle,
                meetLink: updated.googleMeetLink,
                rescheduleUrl,
                recipientRole: 'expert',
              })
              await sendTransactionalEmail({
                bookingId: existing._id,
                emailType: 'meet_link_updated',
                recipientEmail: expertEmail,
                recipientName: expertName,
                recipientRole: 'expert',
                subject: expertEmailData.subject,
                html: expertEmailData.html,
                text: expertEmailData.text,
              })
            }
          } catch (emailErr) {
            console.error('[Email Notification] Failed to send generated meet link email:', emailErr)
          }
        }

        return NextResponse.json({
          success: true,
          googleMeetCreated: Boolean(updated.googleMeetLink),
          googleMeetLink: updated.googleMeetLink || '',
          googleCalendarEventLink: updated.googleCalendarEventLink || '',
          message: updated.googleMeetLink
            ? 'Google Meet link created and invitations sent to attendees.'
            : 'Calendar event created (in-person session without video link).',
        })
      } catch (calErr: any) {
        return NextResponse.json(
          {
            success: false,
            googleMeetCreated: false,
            error: calErr?.message || 'Failed to generate Google Meet link.',
          },
          { status: 502 },
        )
      }
    }

    const updateDoc: any = {
      updatedAt: now,
    }

    const isFreeEventBooking =
      (existing.bookingType === 'WORKSHOP' ||
        existing.bookingType === 'WEBINAR' ||
        existing.reference?.startsWith('EV-')) &&
      Number(existing.amount || 0) <= 0

    if (action === 'approve' || action === 'mark_paid') {
      const canExpertApproveFreeEvent = auth.session.role === 'expert' && isFreeEventBooking
      if (auth.session.role !== 'admin' && !canExpertApproveFreeEvent) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Access denied: Only platform administrators can approve paid bookings. Experts can approve free workshop/webinar registrations.',
          },
          { status: 403 },
        )
      }

      const manualLink = (googleMeetLink || '').trim()
      if (manualLink && !isValidHttpsUrl(manualLink)) {
        return NextResponse.json(
          { success: false, error: 'Manual Google Meet link must be a valid https:// URL.' },
          { status: 400 },
        )
      }

      updateDoc.status = 'confirmed'
      updateDoc.paymentStatus = 'verified'
      updateDoc.verifiedBy = new ObjectId(auth.session.userId)
      updateDoc.verifiedAt = now
      updateDoc.processedAt = now
      if (adminNotes) updateDoc.adminNotes = adminNotes

      // Ensure session timestamps exist
      if (!existing.sessionStartAt || !existing.sessionEndAt) {
        const bounds = computeSessionBounds(
          existing.date,
          existing.time,
          existing.durationMinutes || 45,
          existing.timezone || 'Africa/Cairo',
        )
        updateDoc.sessionStartAt = bounds.sessionStartAt
        updateDoc.sessionEndAt = bounds.sessionEndAt
      }

      await bookingsCol.updateOne({ _id: bookingObjId }, { $set: updateDoc })

      // Synchronize associated payment process if one exists
      try {
        const paymentProcessesCol = await getPaymentProcessesCollection()
        await paymentProcessesCol.updateOne(
          {
            $or: [
              { bookingReference: existing.reference },
              { bookingId: existing._id.toString() },
              ...(existing.kashierSessionId ? [{ kashierSessionId: existing.kashierSessionId }] : []),
            ],
          },
          {
            $set: {
              status: 'verified',
              verifiedAt: now,
              processedAt: now,
              adminMarkedPaidBy: new ObjectId(auth.session.userId),
            },
          },
        )
      } catch (procErr: any) {
        console.error('[PaymentProcess Sync Warning on Admin Approve]:', procErr?.message)
      }

      // Automatically generate a real Google Meet link via BokBok Google OAuth integration
      let finalMeetLink = (manualLink || existing.googleMeetLink?.trim() || '').trim()
      let calendarEventLink = existing.googleCalendarEventLink || ''
      let calendarWarning: string | undefined = undefined

      if (!finalMeetLink && existing.deliveryMode !== 'IN_PERSON') {
        try {
          const calBooking = await confirmBookingAndCreateCalendar(bookingObjId.toString())
          if (calBooking?.googleMeetLink) {
            finalMeetLink = calBooking.googleMeetLink
            updateDoc.googleMeetLink = calBooking.googleMeetLink
          }
          if (calBooking?.googleCalendarEventId) {
            updateDoc.googleCalendarEventId = calBooking.googleCalendarEventId
          }
          if (calBooking?.googleCalendarEventLink) {
            calendarEventLink = calBooking.googleCalendarEventLink
            updateDoc.googleCalendarEventLink = calBooking.googleCalendarEventLink
          }
        } catch (calErr: any) {
          console.error('[Google Calendar] Failed to create event on approve:', calErr?.message)
          calendarWarning =
            calErr?.message ||
            'Booking was marked confirmed, but Google Meet link generation failed.'
        }
      } else if (finalMeetLink && finalMeetLink !== existing.googleMeetLink) {
        await bookingsCol.updateOne(
          { _id: bookingObjId },
          {
            $set: { googleMeetLink: finalMeetLink, googleMeetUpdatedAt: now },
            $unset: { googleMeetError: '' },
          },
        )
      }

      // Send Confirmation Email to Client and Expert (protecting emails from each other; meeting link sent 15m before session)
      try {
        const updatedBooking = {
          ...existing,
          ...updateDoc,
          googleMeetLink: finalMeetLink || undefined,
        }

        // 1. To Client (shows expert name, does NOT expose expert email or meeting link)
        const emailPromises: Promise<any>[] = []
        if (existing.clientEmail) {
          const clientEmailData = renderBookingConfirmationEmail({
            booking: updatedBooking,
            expertName,
            clientName: existing.clientName,
            serviceTitle,
            rescheduleUrl: clientPageUrl,
            recipientRole: 'client',
          })
          emailPromises.push(
            sendTransactionalEmail({
              bookingId: existing._id,
              emailType: 'booking_confirmed',
              recipientEmail: existing.clientEmail,
              recipientName: existing.clientName,
              recipientRole: 'client',
              subject: clientEmailData.subject,
              html: clientEmailData.html,
              text: clientEmailData.text,
            })
          )
        }

        // 2. To Expert (shows client name, does NOT expose client email or meeting link)
        if (expertEmail) {
          const expertEmailData = renderBookingConfirmationEmail({
            booking: updatedBooking,
            expertName,
            clientName: existing.clientName,
            serviceTitle,
            rescheduleUrl: expertPageUrl,
            recipientRole: 'expert',
          })
          emailPromises.push(
            sendTransactionalEmail({
              bookingId: existing._id,
              emailType: 'booking_confirmed',
              recipientEmail: expertEmail,
              recipientName: expertName,
              recipientRole: 'expert',
              subject: expertEmailData.subject,
              html: expertEmailData.html,
              text: expertEmailData.text,
            })
          )
        }

        // Dispatch initial confirmation emails concurrently with timeout guard
        await Promise.race([
          Promise.allSettled([
            ...emailPromises,
            notifyBookingConfirmed({
              bookingId: existing._id!,
              reference: existing.reference,
              clientId: existing.clientId,
              clientEmail: existing.clientEmail,
              clientName: existing.clientName,
              expertId: existing.expertId,
              expertName,
              serviceTitleEn: existing.serviceTitle?.en || serviceTitle,
              serviceTitleAr: existing.serviceTitle?.ar,
              date: existing.date,
              time: existing.time,
            }).catch((err) => console.error('[Dashboard Approve] Push notification failed:', err)),
          ]),
          new Promise((resolve) => setTimeout(resolve, 8000)),
        ])

        // 3. If session starts within 15 minutes, send the Before-Session reminder with Meet link immediately
        const timezone = existing.timezone || 'Africa/Cairo'
        const sessionStart =
          updatedBooking.sessionStartAt ||
          computeSessionBounds(
            existing.date,
            existing.time,
            existing.durationMinutes || 45,
            timezone,
          ).sessionStartAt

        const msUntilStart = sessionStart.getTime() - now.getTime()
        if (
          finalMeetLink &&
          msUntilStart > 0 &&
          msUntilStart <= 15 * 60 * 1000 &&
          !existing.reminders?.beforeSessionReminderSentAt
        ) {
          await bookingsCol.updateOne(
            { _id: bookingObjId },
            { $set: { 'reminders.beforeSessionReminderSentAt': now } },
          )

          const urgentPromises: Promise<any>[] = []
          const minutesBefore = Math.max(1, Math.round(msUntilStart / 60000))

          if (existing.clientEmail) {
            const clientBeforeEmail = renderBeforeSessionReminderEmail({
              booking: updatedBooking,
              expertName,
              clientName: existing.clientName,
              serviceTitle,
              meetLink: clientJoinUrl,
              minutesBefore,
              recipientRole: 'client',
            })
            urgentPromises.push(
              sendTransactionalEmail({
                bookingId: existing._id,
                emailType: 'reminder_before_session',
                recipientEmail: existing.clientEmail,
                recipientName: existing.clientName,
                recipientRole: 'client',
                subject: clientBeforeEmail.subject,
                html: clientBeforeEmail.html,
                text: clientBeforeEmail.text,
              })
            )
          }

          if (expertEmail) {
            const expertBeforeEmail = renderBeforeSessionReminderEmail({
              booking: updatedBooking,
              expertName,
              clientName: existing.clientName,
              serviceTitle,
              meetLink: expertJoinUrl,
              minutesBefore,
              recipientRole: 'expert',
            })
            urgentPromises.push(
              sendTransactionalEmail({
                bookingId: existing._id,
                emailType: 'reminder_before_session',
                recipientEmail: expertEmail,
                recipientName: expertName,
                recipientRole: 'expert',
                subject: expertBeforeEmail.subject,
                html: expertBeforeEmail.html,
                text: expertBeforeEmail.text,
              })
            )
          }

          await Promise.race([
            Promise.allSettled(urgentPromises),
            new Promise((resolve) => setTimeout(resolve, 8000)),
          ])
        }
      } catch (emailErr) {
        console.error('[Email Notification] Failed to send confirmation email:', emailErr)
      }

      return NextResponse.json({
        success: true,
        googleMeetCreated: Boolean(finalMeetLink),
        googleMeetLink: finalMeetLink || '',
        googleCalendarEventLink: calendarEventLink,
        ...(calendarWarning ? { calendarWarning } : {}),
        message: calendarWarning
          ? 'Booking marked confirmed, but Google Meet link could not be generated automatically.'
          : finalMeetLink
            ? 'Booking confirmed and Google Meet link created. Confirmation notifications sent to client and expert.'
            : 'Booking confirmed.',
      })
    } else if (action === 'update_meet_link') {
      const trimmedLink = (googleMeetLink || '').trim()
      if (!trimmedLink || !isValidHttpsUrl(trimmedLink)) {
        return NextResponse.json(
          { success: false, error: 'A valid https:// Google Meet link is required' },
          { status: 400 },
        )
      }

      updateDoc.googleMeetLink = trimmedLink
      updateDoc.googleMeetUpdatedAt = now

      await bookingsCol.updateOne(
        { _id: bookingObjId },
        {
          $set: updateDoc,
          $unset: { googleMeetError: '' },
        },
      )

      // If booking is already confirmed, notify both parties of the updated link
      if (existing.status === 'confirmed') {
        try {
          const updatedBooking = { ...existing, ...updateDoc }

          // To Client
          const clientEmailData = renderMeetLinkUpdatedEmail({
            booking: updatedBooking,
            expertName,
            clientName: existing.clientName,
            serviceTitle,
            meetLink: trimmedLink,
            rescheduleUrl,
            recipientRole: 'client',
          })
          await sendTransactionalEmail({
            bookingId: existing._id,
            emailType: 'meet_link_updated',
            recipientEmail: existing.clientEmail,
            recipientName: existing.clientName,
            recipientRole: 'client',
            subject: clientEmailData.subject,
            html: clientEmailData.html,
            text: clientEmailData.text,
          })

          // To Expert
          if (expertEmail) {
            const expertEmailData = renderMeetLinkUpdatedEmail({
              booking: updatedBooking,
              expertName,
              clientName: existing.clientName,
              serviceTitle,
              meetLink: trimmedLink,
              rescheduleUrl,
              recipientRole: 'expert',
            })
            await sendTransactionalEmail({
              bookingId: existing._id,
              emailType: 'meet_link_updated',
              recipientEmail: expertEmail,
              recipientName: expertName,
              recipientRole: 'expert',
              subject: expertEmailData.subject,
              html: expertEmailData.html,
              text: expertEmailData.text,
            })
          }

          if (existing._id) {
            await notifyBookingUpdate({
              bookingId: existing._id,
              reference: existing.reference,
              clientId: existing.clientId,
              clientEmail: existing.clientEmail,
              clientName: existing.clientName,
              expertId: existing.expertId,
              expertName,
              serviceTitleEn: existing.serviceTitle?.en || serviceTitle,
              serviceTitleAr: existing.serviceTitle?.ar,
              date: existing.date,
              time: existing.time,
              updateKey: `meet_link_${Date.now()}`,
              titleEn: 'Meeting Link Updated',
              bodyEn: `Your Google Meet link for "${serviceTitle}" on ${existing.date} is ready.`,
              titleAr: 'تم تحديث رابط الجلسة',
              bodyAr: `رابط Google Meet لجلستك يوم ${existing.date} جاهز الآن.`,
              notifyClient: true,
              notifyExpert: true,
            }).catch((err) => console.error('[Meet Link Update] Push notification failed:', err))
          }
        } catch (emailErr) {
          console.error('[Email Notification] Failed to send meet link update email:', emailErr)
        }
      }

      return NextResponse.json({
        success: true,
        googleMeetCreated: true,
        googleMeetLink: trimmedLink,
        message: 'Google Meet link saved and emailed to attendees.',
      })
    } else if (action === 'promote_waitlist') {
      const canExpertPromoteFree = auth.session.role === 'expert' && isFreeEventBooking
      if (auth.session.role !== 'admin' && !canExpertPromoteFree) {
        return NextResponse.json(
          {
            success: false,
            error: 'Access denied: Only admins (or experts for free events) can promote from waitlist.',
          },
          { status: 403 },
        )
      }
      if (existing.status !== 'waitlisted') {
        return NextResponse.json(
          { success: false, error: 'Only waitlisted registrations can be promoted.' },
          { status: 400 },
        )
      }

      if (existing.serviceId) {
        const servicesCol = await getServicesCollection()
        const srv = await servicesCol.findOne({ _id: toObjectId(existing.serviceId) })
        const cap = srv?.event?.capacity || 0
        if (cap > 0) {
          const seatInc = await servicesCol.updateOne(
            {
              _id: toObjectId(existing.serviceId),
              $or: [
                { 'event.registeredCount': { $lt: cap } },
                { 'event.registeredCount': { $exists: false } },
              ],
            },
            { $inc: { 'event.registeredCount': 1 } },
          )
          if (seatInc.modifiedCount === 0) {
            return NextResponse.json(
              {
                success: false,
                error: 'Event is currently at full capacity. Increase capacity or release a seat first.',
              },
              { status: 409 },
            )
          }
        }
        if (!existing.googleMeetLink && srv?.event?.joinUrl && srv.deliveryMode !== 'IN_PERSON') {
          updateDoc.googleMeetLink = srv.event.joinUrl
          if (srv.event.googleCalendarEventId) {
            updateDoc.googleCalendarEventId = srv.event.googleCalendarEventId
          }
          if (srv.event.googleCalendarEventLink) {
            updateDoc.googleCalendarEventLink = srv.event.googleCalendarEventLink
          }
          if (srv.event.googleMeetSpaceName) {
            updateDoc.googleMeetSpaceName = srv.event.googleMeetSpaceName
          }
        }
      }

      updateDoc.status = 'confirmed'
      updateDoc.registrationType = 'seat'
      updateDoc.paymentStatus = isFreeEventBooking ? 'verified' : existing.paymentStatus || 'pending'
      updateDoc.verifiedBy = new ObjectId(auth.session.userId)
      updateDoc.verifiedAt = now
      await bookingsCol.updateOne({ _id: bookingObjId }, { $set: updateDoc })

      try {
        if (existing.clientEmail) {
          const promotedBooking = { ...existing, ...updateDoc }
          const emailData = renderEventWaitlistPromotedEmail({
            booking: promotedBooking,
            expertName,
            clientName: existing.clientName,
            serviceTitle,
            bookingUrl: clientPageUrl,
          })
          await sendTransactionalEmail({
            bookingId: existing._id,
            emailType: 'event_waitlist_promoted',
            recipientEmail: existing.clientEmail,
            recipientName: existing.clientName,
            recipientRole: 'client',
            subject: emailData.subject,
            html: emailData.html,
            text: emailData.text,
          })
        }
      } catch (emailErr) {
        console.error('[Email Notification] Failed to send waitlist promotion email:', emailErr)
      }

      return NextResponse.json({
        success: true,
        message: 'Attendee promoted from waitlist and notified by email.',
      })
    } else if (action === 'reject') {
      if (auth.session.role !== 'admin') {
        return NextResponse.json(
          {
            success: false,
            error: 'Access denied: Only administrators can decline or reject bookings.',
          },
          { status: 403 },
        )
      }
      updateDoc.status = 'rejected'
      updateDoc.paymentStatus = isFreeEventBooking ? 'pending' : 'rejected'
      updateDoc.adminNotes = adminNotes || (isFreeEventBooking ? 'Registration declined' : 'Payment receipt not accepted')

      await bookingsCol.updateOne({ _id: bookingObjId }, { $set: updateDoc })

      if (
        existing.status !== 'cancelled' &&
        existing.status !== 'rejected' &&
        existing.status !== 'waitlisted' &&
        existing.serviceId
      ) {
        await decrementEventRegisteredCount(existing.serviceId)
      }

      const isGroupEventBooking =
        existing.bookingType === 'WEBINAR' || existing.bookingType === 'WORKSHOP'

      if (existing.googleCalendarEventId && !isGroupEventBooking) {
        try {
          await deleteCalendarEvent(existing.googleCalendarEventId)
        } catch (calErr: any) {
          console.error('[Google Calendar] Failed to delete event on reject:', calErr?.message)
        }
      }
    } else if (action === 'cancel') {
      updateDoc.status = 'cancelled'
      updateDoc.attendanceStatus = 'cancelled'
      if (adminNotes) updateDoc.adminNotes = adminNotes

      await bookingsCol.updateOne({ _id: bookingObjId }, { $set: updateDoc })

      if (
        existing.status !== 'cancelled' &&
        existing.status !== 'rejected' &&
        existing.status !== 'waitlisted' &&
        existing.serviceId
      ) {
        await decrementEventRegisteredCount(existing.serviceId)
      }

      const isGroupEventBooking =
        existing.bookingType === 'WEBINAR' || existing.bookingType === 'WORKSHOP'

      if (existing.googleCalendarEventId && !isGroupEventBooking) {
        try {
          await deleteCalendarEvent(existing.googleCalendarEventId)
        } catch (calErr: any) {
          console.error('[Google Calendar] Failed to delete event on cancel:', calErr?.message)
        }
      }

      if (existing._id) {
        await notifyBookingCancelled({
          bookingId: existing._id,
          reference: existing.reference,
          clientId: existing.clientId,
          clientEmail: existing.clientEmail,
          clientName: existing.clientName,
          expertId: existing.expertId,
          expertName,
          serviceTitleEn: existing.serviceTitle?.en || serviceTitle,
          serviceTitleAr: existing.serviceTitle?.ar,
          date: existing.date,
          time: existing.time,
          cancelledByRole: auth.session.role === 'admin' ? 'admin' : 'expert',
        }).catch((err) => console.error('[Dashboard Cancel] Push notification failed:', err))
      }
    } else if (action === 'edit') {
      if (auth.session.role !== 'admin') {
        return NextResponse.json(
          {
            success: false,
            error: 'Access denied: Only platform administrators can edit booking details.',
          },
          { status: 403 },
        )
      }
      const { updates } = body
      if (updates && typeof updates === 'object') {
        if (updates.clientName) updateDoc.clientName = String(updates.clientName).trim()
        if (updates.clientEmail) updateDoc.clientEmail = String(updates.clientEmail).trim().toLowerCase()
        if (updates.clientPhone !== undefined) updateDoc.clientPhone = String(updates.clientPhone).trim()
        if (updates.date) updateDoc.date = updates.date
        if (updates.time) updateDoc.time = updates.time
        if (updates.durationMinutes !== undefined) updateDoc.durationMinutes = Number(updates.durationMinutes) || 30

        // Recompute sessionStartAt / sessionEndAt whenever admin changes date, time, or duration
        if (updates.date || updates.time || updates.durationMinutes !== undefined) {
          const effectiveDate = String(updateDoc.date ?? existing.date)
          const effectiveTime = String(updateDoc.time ?? existing.time)
          const effectiveDuration = Number(updateDoc.durationMinutes ?? existing.durationMinutes ?? 45)
          const bounds = computeSessionBounds(
            effectiveDate,
            effectiveTime,
            effectiveDuration,
            existing.timezone || 'Africa/Cairo',
          )
          updateDoc.sessionStartAt = bounds.sessionStartAt
          updateDoc.sessionEndAt = bounds.sessionEndAt
        }
        if (updates.amount !== undefined) updateDoc.amount = Number(updates.amount) || 0
        if (updates.currency) updateDoc.currency = updates.currency
        if (updates.status) {
          updateDoc.status = updates.status
          if (updates.status === 'confirmed' && !existing.sessionStartAt) {
            updateDoc.attendanceStatus = 'pending'
          }
          if (
            (updates.status === 'cancelled' || updates.status === 'rejected') &&
            existing.status !== 'cancelled' &&
            existing.status !== 'rejected' &&
            existing.serviceId
          ) {
            await decrementEventRegisteredCount(existing.serviceId)
          } else if (
            updates.status === 'confirmed' &&
            (existing.status === 'cancelled' || existing.status === 'rejected') &&
            existing.serviceId
          ) {
            await incrementEventRegisteredCount(existing.serviceId)
          }
        }
        if (updates.paymentStatus) updateDoc.paymentStatus = updates.paymentStatus
        if (updates.googleMeetLink !== undefined) updateDoc.googleMeetLink = updates.googleMeetLink
        if (updates.adminNotes !== undefined) updateDoc.adminNotes = updates.adminNotes
      }
      await bookingsCol.updateOne({ _id: bookingObjId }, { $set: updateDoc })
    } else if (action === 'process_refund') {
      if (auth.session.role !== 'admin') {
        return NextResponse.json(
          {
            success: false,
            error: 'Access denied: Only administrators can process refunds.',
          },
          { status: 403 },
        )
      }
      if (!existing.cancellation || existing.cancellation.refundStatus !== 'pending_admin') {
        return NextResponse.json(
          { success: false, error: 'This booking does not have a pending InstaPay refund request.' },
          { status: 400 },
        )
      }

      const refundReference =
        typeof body.refundReference === 'string' ? body.refundReference.trim().slice(0, 200) : ''
      const refundNotes =
        typeof body.adminNotes === 'string' ? body.adminNotes.trim().slice(0, 1000) : ''

      await bookingsCol.updateOne(
        { _id: bookingObjId },
        {
          $set: {
            'cancellation.refundStatus': 'processed',
            'cancellation.refundReference': refundReference || undefined,
            'cancellation.refundAdminNotes': refundNotes || undefined,
            'cancellation.refundProcessedAt': now,
            'cancellation.refundProcessedBy': new ObjectId(auth.session.userId),
            updatedAt: now,
          },
        },
      )

      try {
        if (existing.clientEmail) {
          const emailData = renderRefundProcessedEmail({
            booking: existing,
            clientName: existing.clientName,
            serviceTitle,
            refundAmount: existing.cancellation.refundAmount,
            refundPercentage: existing.cancellation.refundPercentage,
            refundReference: refundReference || undefined,
            adminNotes: refundNotes || undefined,
            bookingUrl: clientPageUrl,
          })
          await sendTransactionalEmail({
            bookingId: existing._id,
            emailType: 'refund_processed',
            recipientEmail: existing.clientEmail,
            recipientName: existing.clientName,
            recipientRole: 'client',
            subject: emailData.subject,
            html: emailData.html,
            text: emailData.text,
          })
        }
      } catch (emailErr) {
        console.error('[Email Notification] Failed to send refund processed email:', emailErr)
      }

      return NextResponse.json({
        success: true,
        message: 'InstaPay refund marked as processed and client notified by email.',
      })
    } else {
      return NextResponse.json(
        { success: false, error: `Unsupported booking action: ${String(action)}` },
        { status: 400 },
      )
    }

    return NextResponse.json({
      success: true,
      message: `Booking ${action === 'cancel' ? 'cancelled' : `${action}d`} successfully`,
    })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update booking' },
      { status: 500 },
    )
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await resolveAuth(request)
    if (auth.error || !auth.session) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status })
    }

    if (auth.session.role !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Only administrators can delete bookings.' },
        { status: 403 }
      )
    }

    const { searchParams } = new URL(request.url)
    let id = searchParams.get('id') || searchParams.get('bookingId')
    if (!id) {
      try {
        const body = await request.json()
        id = body.id || body.bookingId
      } catch { }
    }

    if (!id) {
      return NextResponse.json({ success: false, error: 'Booking ID is required' }, { status: 400 })
    }

    const bookingObjId = toObjectId(id)
    const bookingsCol = await getBookingsCollection()

    const existing = await bookingsCol.findOne({ _id: bookingObjId })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Booking not found' }, { status: 404 })
    }

    if (existing.status !== 'cancelled' && existing.status !== 'rejected' && existing.serviceId) {
      await decrementEventRegisteredCount(existing.serviceId)
    }

    const isGroupEventBooking =
      existing.bookingType === 'WEBINAR' || existing.bookingType === 'WORKSHOP'

    if (existing.googleCalendarEventId && !isGroupEventBooking) {
      try {
        await deleteCalendarEvent(existing.googleCalendarEventId)
      } catch (calErr: any) {
        console.error('[Google Calendar] Failed to delete event on booking delete:', calErr?.message)
      }
    }

    await bookingsCol.deleteOne({ _id: bookingObjId })

    return NextResponse.json({
      success: true,
      message: 'Booking deleted successfully',
    })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete booking' },
      { status: 500 }
    )
  }
}
