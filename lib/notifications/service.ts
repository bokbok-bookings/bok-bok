import 'server-only'
import { ObjectId } from 'mongodb'
import {
  getExpertsCollection,
  getNotificationLogsCollection,
  getUsersCollection,
  toObjectId,
  type NotificationEventType,
} from '@/lib/db'
import {
  getActiveSubscriptionsForUser,
  getUserNotificationPreferences,
} from '@/lib/push/subscriptions'
import { isWebPushConfigured, sendWebPushToSubscription } from '@/lib/push/web-push'

export interface SendNotificationInput {
  userId: string | ObjectId
  type: NotificationEventType
  title: string
  body: string
  titleAr?: string
  bodyAr?: string
  url: string
  bookingId?: string | ObjectId
  dedupeKey?: string
  tag?: string
  language?: 'en' | 'ar'
  ignorePreferences?: boolean
}

export interface SendNotificationResult {
  success: boolean
  status: 'sent' | 'skipped' | 'failed'
  deliveredCount: number
  failedCount: number
  reason?: string
}

const REMINDER_TYPES = new Set<NotificationEventType>(['CONSULTATION_REMINDER'])
const BOOKING_TYPES = new Set<NotificationEventType>([
  'BOOKING_CREATED',
  'NEW_BOOKING',
  'BOOKING_CONFIRMED',
  'RESCHEDULE_PROPOSED',
  'RESCHEDULE_ACCEPTED',
  'BOOKING_RESCHEDULED',
  'BOOKING_CANCELLED',
  'BOOKING_UPDATED',
])

function sanitizeDestinationUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '/').trim()
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed
  }
  try {
    const parsed = new URL(trimmed)
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return '/'
  }
}

async function resolveUserIdByEmail(email?: string): Promise<ObjectId | null> {
  if (!email) return null
  try {
    const usersCol = await getUsersCollection()
    const user = await usersCol.findOne(
      { email: email.trim().toLowerCase() },
      { projection: { _id: 1 } },
    )
    return user?._id || null
  } catch {
    return null
  }
}

async function resolveExpertUserId(expertId?: string | ObjectId): Promise<ObjectId | null> {
  if (!expertId) return null
  try {
    const expertObjId = toObjectId(expertId)
    const expertsCol = await getExpertsCollection()
    const expert = await expertsCol.findOne(
      { _id: expertObjId },
      { projection: { userId: 1 } },
    )
    if (expert?.userId) return expert.userId

    const usersCol = await getUsersCollection()
    const user = await usersCol.findOne(
      { expertId: expertObjId },
      { projection: { _id: 1 } },
    )
    return user?._id || null
  } catch {
    return null
  }
}

async function send(input: SendNotificationInput): Promise<SendNotificationResult> {
  const safeUrl = sanitizeDestinationUrl(input.url)

  try {
    const userObjId = toObjectId(input.userId)
    const bookingObjId = input.bookingId ? toObjectId(input.bookingId) : undefined
    const logsCol = await getNotificationLogsCollection()

    // 1. Deduplication check
    if (input.dedupeKey) {
      const existing = await logsCol.findOne({
        dedupeKey: input.dedupeKey,
        status: 'sent',
      })
      if (existing) {
        return {
          success: true,
          status: 'skipped',
          deliveredCount: 0,
          failedCount: 0,
          reason: 'Duplicate notification skipped',
        }
      }
    }

    // 2. Check server VAPID config
    if (!isWebPushConfigured()) {
      return {
        success: false,
        status: 'skipped',
        deliveredCount: 0,
        failedCount: 0,
        reason: 'Web Push VAPID keys are not configured',
      }
    }

    // 3. Check user notification preferences
    const prefs = await getUserNotificationPreferences(userObjId)
    if (!input.ignorePreferences) {
      if (!prefs.pushEnabled) {
        return {
          success: true,
          status: 'skipped',
          deliveredCount: 0,
          failedCount: 0,
          reason: 'User disabled push notifications',
        }
      }
      if (BOOKING_TYPES.has(input.type) && !prefs.bookingNotifications) {
        return {
          success: true,
          status: 'skipped',
          deliveredCount: 0,
          failedCount: 0,
          reason: 'User disabled booking notifications',
        }
      }
      if (REMINDER_TYPES.has(input.type) && !prefs.consultationReminders) {
        return {
          success: true,
          status: 'skipped',
          deliveredCount: 0,
          failedCount: 0,
          reason: 'User disabled consultation reminders',
        }
      }
    }

    // 4. Load active subscriptions across all user devices
    const subscriptions = await getActiveSubscriptionsForUser(userObjId)
    if (subscriptions.length === 0) {
      return {
        success: true,
        status: 'skipped',
        deliveredCount: 0,
        failedCount: 0,
        reason: 'No active push subscriptions for user',
      }
    }

    // 5. Deliver to each active device (localized per subscription or user preference)
    let deliveredCount = 0
    let failedCount = 0

    await Promise.all(
      subscriptions.map(async (sub) => {
        const effectiveLang: 'en' | 'ar' =
          input.language || sub.language || prefs.preferredLanguage || 'en'
        const title = effectiveLang === 'ar' && input.titleAr ? input.titleAr : input.title
        const body = effectiveLang === 'ar' && input.bodyAr ? input.bodyAr : input.body
        const localizedUrl =
          effectiveLang === 'ar' && !safeUrl.startsWith('/ar')
            ? safeUrl === '/'
              ? '/ar'
              : `/ar${safeUrl}`
            : safeUrl

        const res = await sendWebPushToSubscription(sub, {
          title,
          body,
          url: localizedUrl,
          tag: input.tag || `${input.type}:${bookingObjId?.toString() || 'general'}`,
          type: input.type,
          bookingId: bookingObjId?.toString(),
          dir: effectiveLang === 'ar' ? 'rtl' : 'ltr',
          lang: effectiveLang,
        })

        if (res.success) deliveredCount++
        else failedCount++
      }),
    )

    const status: 'sent' | 'failed' = deliveredCount > 0 ? 'sent' : 'failed'

    // 6. Log delivery result
    await logsCol
      .insertOne({
        userId: userObjId,
        bookingId: bookingObjId,
        type: input.type,
        channel: 'push',
        dedupeKey: input.dedupeKey,
        title: input.title,
        body: input.body,
        url: safeUrl,
        status,
        deliveredCount,
        failedCount,
        createdAt: new Date(),
      })
      .catch((err) => console.warn('[NotificationService] Failed to log notification:', err))

    return {
      success: deliveredCount > 0,
      status,
      deliveredCount,
      failedCount,
      reason: deliveredCount === 0 ? 'All device deliveries failed' : undefined,
    }
  } catch (err: any) {
    console.error('[NotificationService] Unexpected error:', err?.message || err)
    return {
      success: false,
      status: 'failed',
      deliveredCount: 0,
      failedCount: 1,
      reason: err?.message || 'Unexpected notification error',
    }
  }
}

async function sendToClient(
  params: Omit<SendNotificationInput, 'userId'> & {
    clientId?: string | ObjectId | null
    clientEmail?: string | null
  },
): Promise<SendNotificationResult> {
  const userId =
    params.clientId || (await resolveUserIdByEmail(params.clientEmail || undefined))
  if (!userId) {
    return {
      success: true,
      status: 'skipped',
      deliveredCount: 0,
      failedCount: 0,
      reason: 'No registered client user found for booking',
    }
  }
  return send({ ...params, userId })
}

async function sendToExpert(
  params: Omit<SendNotificationInput, 'userId'> & {
    expertId: string | ObjectId
  },
): Promise<SendNotificationResult> {
  const userId = await resolveExpertUserId(params.expertId)
  if (!userId) {
    return {
      success: true,
      status: 'skipped',
      deliveredCount: 0,
      failedCount: 0,
      reason: 'No user account linked to expert profile',
    }
  }
  return send({ ...params, userId })
}

export const notificationService = {
  send,
  sendToClient,
  sendToExpert,
  resolveUserIdByEmail,
  resolveExpertUserId,
}
