import 'server-only'
import type { ObjectId } from 'mongodb'
import { notificationService } from './service'

export interface BookingNotificationContext {
  bookingId: string | ObjectId
  reference?: string
  clientId?: string | ObjectId | null
  clientEmail?: string | null
  clientName: string
  expertId: string | ObjectId
  expertName: string
  serviceTitleEn?: string
  serviceTitleAr?: string
  date: string
  time: string
}

function getServiceTitles(ctx: BookingNotificationContext) {
  const en = ctx.serviceTitleEn || 'Consultation Session'
  const ar = ctx.serviceTitleAr || ctx.serviceTitleEn || 'جلسة استشارية'
  return { en, ar }
}

/**
 * 1. Booking Created (Client + Expert)
 */
export async function notifyBookingCreated(ctx: BookingNotificationContext) {
  const idStr = ctx.bookingId.toString()
  const title = getServiceTitles(ctx)

  await Promise.allSettled([
    notificationService.sendToClient({
      clientId: ctx.clientId,
      clientEmail: ctx.clientEmail,
      bookingId: ctx.bookingId,
      type: 'BOOKING_CREATED',
      dedupeKey: `booking_created:client:${idStr}`,
      title: 'Booking Created',
      body: `Your booking for ${title.en} with ${ctx.expertName} on ${ctx.date} at ${ctx.time} was received.`,
      titleAr: 'تم إنشاء حجزك',
      bodyAr: `تم استلام حجزك لـ ${title.ar} مع ${ctx.expertName} يوم ${ctx.date} الساعة ${ctx.time}.`,
      url: `/bookings/${idStr}`,
    }),
    notificationService.sendToExpert({
      expertId: ctx.expertId,
      bookingId: ctx.bookingId,
      type: 'NEW_BOOKING',
      dedupeKey: `new_booking:expert:${idStr}`,
      title: 'New Consultation Booking!',
      body: `${ctx.clientName} booked ${title.en} for ${ctx.date} at ${ctx.time}.`,
      titleAr: 'حجز استشارة جديد!',
      bodyAr: `قام ${ctx.clientName} بحجز ${title.ar} يوم ${ctx.date} الساعة ${ctx.time}.`,
      url: '/dashboard/bookings',
    }),
  ])
}

/**
 * 2. Booking Confirmed (Client + Expert)
 */
export async function notifyBookingConfirmed(ctx: BookingNotificationContext) {
  const idStr = ctx.bookingId.toString()
  const title = getServiceTitles(ctx)

  await Promise.allSettled([
    notificationService.sendToClient({
      clientId: ctx.clientId,
      clientEmail: ctx.clientEmail,
      bookingId: ctx.bookingId,
      type: 'BOOKING_CONFIRMED',
      dedupeKey: `booking_confirmed:client:${idStr}`,
      title: 'Booking Confirmed!',
      body: `Your session "${title.en}" with ${ctx.expertName} on ${ctx.date} at ${ctx.time} is confirmed.`,
      titleAr: 'تم تأكيد حجزك!',
      bodyAr: `تم تأكيد جلستك "${title.ar}" مع ${ctx.expertName} يوم ${ctx.date} الساعة ${ctx.time}.`,
      url: `/bookings/${idStr}`,
    }),
    notificationService.sendToExpert({
      expertId: ctx.expertId,
      bookingId: ctx.bookingId,
      type: 'NEW_BOOKING',
      dedupeKey: `booking_confirmed:expert:${idStr}`,
      title: 'Booking Confirmed!',
      body: `${ctx.clientName}'s booking for ${title.en} on ${ctx.date} at ${ctx.time} is now confirmed.`,
      titleAr: 'تم تأكيد الحجز!',
      bodyAr: `تم تأكيد حجز ${ctx.clientName} لـ ${title.ar} يوم ${ctx.date} الساعة ${ctx.time}.`,
      url: '/dashboard/bookings',
    }),
  ])
}

/**
 * 3. Booking Rescheduled (Client + Expert)
 * Uses existing Bok Bok immediate reschedule workflow.
 */
export async function notifyBookingRescheduled(
  ctx: BookingNotificationContext & {
    previousDate: string
    previousTime: string
    changedByRole: 'client' | 'expert' | 'admin'
  },
) {
  const idStr = ctx.bookingId.toString()
  const title = getServiceTitles(ctx)
  const dedupeStamp = `${ctx.date}_${ctx.time}`

  await Promise.allSettled([
    notificationService.sendToClient({
      clientId: ctx.clientId,
      clientEmail: ctx.clientEmail,
      bookingId: ctx.bookingId,
      type: 'BOOKING_RESCHEDULED',
      dedupeKey: `rescheduled:client:${idStr}:${dedupeStamp}`,
      title: 'Consultation Rescheduled',
      body: `Your session "${title.en}" with ${ctx.expertName} moved to ${ctx.date} at ${ctx.time}.`,
      titleAr: 'تم تعديل موعد الجلسة',
      bodyAr: `تم نقل جلستك "${title.ar}" مع ${ctx.expertName} إلى ${ctx.date} الساعة ${ctx.time}.`,
      url: `/bookings/${idStr}`,
    }),
    notificationService.sendToExpert({
      expertId: ctx.expertId,
      bookingId: ctx.bookingId,
      type: 'BOOKING_RESCHEDULED',
      dedupeKey: `rescheduled:expert:${idStr}:${dedupeStamp}`,
      title: 'Consultation Rescheduled',
      body: `${ctx.clientName}'s session "${title.en}" is now scheduled for ${ctx.date} at ${ctx.time}.`,
      titleAr: 'تم تعديل موعد الجلسة',
      bodyAr: `أصبح موعد جلسة ${ctx.clientName} (${title.ar}) يوم ${ctx.date} الساعة ${ctx.time}.`,
      url: '/dashboard/bookings',
    }),
  ])
}

/**
 * 4. Booking Cancelled (Client + Expert)
 */
export async function notifyBookingCancelled(
  ctx: BookingNotificationContext & {
    cancelledByRole: 'client' | 'expert' | 'admin'
  },
) {
  const idStr = ctx.bookingId.toString()
  const title = getServiceTitles(ctx)

  await Promise.allSettled([
    notificationService.sendToClient({
      clientId: ctx.clientId,
      clientEmail: ctx.clientEmail,
      bookingId: ctx.bookingId,
      type: 'BOOKING_CANCELLED',
      dedupeKey: `cancelled:client:${idStr}`,
      title: 'Booking Cancelled',
      body: `Your booking for "${title.en}" with ${ctx.expertName} on ${ctx.date} has been cancelled.`,
      titleAr: 'تم إلغاء الحجز',
      bodyAr: `تم إلغاء حجزك لـ "${title.ar}" مع ${ctx.expertName} يوم ${ctx.date}.`,
      url: '/account',
    }),
    notificationService.sendToExpert({
      expertId: ctx.expertId,
      bookingId: ctx.bookingId,
      type: 'BOOKING_CANCELLED',
      dedupeKey: `cancelled:expert:${idStr}`,
      title: 'Booking Cancelled',
      body: `${ctx.clientName}'s booking for "${title.en}" on ${ctx.date} at ${ctx.time} was cancelled.`,
      titleAr: 'تم إلغاء حجز',
      bodyAr: `تم إلغاء حجز ${ctx.clientName} لـ "${title.ar}" يوم ${ctx.date} الساعة ${ctx.time}.`,
      url: '/dashboard/bookings',
    }),
  ])
}

/**
 * 5. Important Booking Updates (e.g. Meet link updated, waitlist promoted, refund processed)
 */
export async function notifyBookingUpdate(
  ctx: BookingNotificationContext & {
    updateKey: string
    titleEn: string
    bodyEn: string
    titleAr: string
    bodyAr: string
    notifyClient?: boolean
    notifyExpert?: boolean
  },
) {
  const idStr = ctx.bookingId.toString()
  const tasks: Promise<unknown>[] = []

  if (ctx.notifyClient !== false) {
    tasks.push(
      notificationService.sendToClient({
        clientId: ctx.clientId,
        clientEmail: ctx.clientEmail,
        bookingId: ctx.bookingId,
        type: 'BOOKING_UPDATED',
        dedupeKey: `update:${ctx.updateKey}:client:${idStr}`,
        title: ctx.titleEn,
        body: ctx.bodyEn,
        titleAr: ctx.titleAr,
        bodyAr: ctx.bodyAr,
        url: `/bookings/${idStr}`,
      }),
    )
  }

  if (ctx.notifyExpert) {
    tasks.push(
      notificationService.sendToExpert({
        expertId: ctx.expertId,
        bookingId: ctx.bookingId,
        type: 'BOOKING_UPDATED',
        dedupeKey: `update:${ctx.updateKey}:expert:${idStr}`,
        title: ctx.titleEn,
        body: ctx.bodyEn,
        titleAr: ctx.titleAr,
        bodyAr: ctx.bodyAr,
        url: '/dashboard/bookings',
      }),
    )
  }

  await Promise.allSettled(tasks)
}

/**
 * 6. Consultation Reminder (Client + Expert) — mirrors existing email scheduler reminders
 */
export async function notifyConsultationReminder(
  ctx: BookingNotificationContext & {
    reminderKey: string
    titleEn: string
    bodyEn: string
    titleAr: string
    bodyAr: string
  },
) {
  const idStr = ctx.bookingId.toString()

  await Promise.allSettled([
    notificationService.sendToClient({
      clientId: ctx.clientId,
      clientEmail: ctx.clientEmail,
      bookingId: ctx.bookingId,
      type: 'CONSULTATION_REMINDER',
      dedupeKey: `reminder:${ctx.reminderKey}:client:${idStr}`,
      title: ctx.titleEn,
      body: ctx.bodyEn,
      titleAr: ctx.titleAr,
      bodyAr: ctx.bodyAr,
      url: `/bookings/${idStr}`,
    }),
    notificationService.sendToExpert({
      expertId: ctx.expertId,
      bookingId: ctx.bookingId,
      type: 'CONSULTATION_REMINDER',
      dedupeKey: `reminder:${ctx.reminderKey}:expert:${idStr}`,
      title: ctx.titleEn,
      body: ctx.bodyEn,
      titleAr: ctx.titleAr,
      bodyAr: ctx.bodyAr,
      url: '/dashboard/bookings',
    }),
  ])
}
