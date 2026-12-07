import 'server-only'
import { ObjectId } from 'mongodb'
import {
  getPushSubscriptionsCollection,
  getUsersCollection,
  toObjectId,
  type PushDeviceInfo,
  type PushSubscriptionDoc,
  type UserNotificationPreferences,
  type UserRole,
} from '@/lib/db'

export const DEFAULT_NOTIFICATION_PREFERENCES: UserNotificationPreferences = {
  pushEnabled: true,
  bookingNotifications: true,
  consultationReminders: true,
}

export function parseDeviceInfo(userAgent: string): PushDeviceInfo {
  const ua = userAgent || ''

  let os = 'Unknown OS'
  if (/iPhone/i.test(ua)) os = 'iPhone (iOS)'
  else if (/iPad/i.test(ua)) os = 'iPad (iPadOS)'
  else if (/Android/i.test(ua)) os = 'Android'
  else if (/Windows/i.test(ua)) os = 'Windows'
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS'
  else if (/Linux/i.test(ua)) os = 'Linux'

  let browser = 'Browser'
  if (/Edg\//i.test(ua)) browser = 'Edge'
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera'
  else if (/CriOS|Chrome/i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome'
  else if (/FxiOS|Firefox/i.test(ua)) browser = 'Firefox'
  else if (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua)) browser = 'Safari'

  let deviceType: 'mobile' | 'tablet' | 'desktop' = 'desktop'
  if (/iPad|Tablet/i.test(ua)) deviceType = 'tablet'
  else if (/iPhone|iPod|Android.*Mobile|Mobile/i.test(ua)) deviceType = 'mobile'

  const label = `${browser} on ${os}`
  return {
    userAgent: ua.slice(0, 500),
    browser,
    os,
    deviceType,
    label,
  }
}

export function validatePushSubscriptionInput(body: any): {
  valid: boolean
  endpoint?: string
  keys?: { p256dh: string; auth: string }
  error?: string
} {
  const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : ''
  const p256dh = typeof body?.keys?.p256dh === 'string' ? body.keys.p256dh.trim() : ''
  const auth = typeof body?.keys?.auth === 'string' ? body.keys.auth.trim() : ''

  if (!endpoint || !p256dh || !auth) {
    return { valid: false, error: 'Missing required push subscription fields (endpoint, keys.p256dh, keys.auth)' }
  }

  try {
    const parsed = new URL(endpoint)
    if (parsed.protocol !== 'https:') {
      return { valid: false, error: 'Push subscription endpoint must use HTTPS' }
    }
  } catch {
    return { valid: false, error: 'Invalid push subscription endpoint URL' }
  }

  return {
    valid: true,
    endpoint,
    keys: { p256dh, auth },
  }
}

/**
 * Upserts a push subscription for either an authenticated user or a guest visitor.
 * Prevents duplicates by keying on unique `endpoint`.
 * Supports multiple devices per user.
 */
export async function upsertPushSubscription(params: {
  userId?: string | ObjectId | null
  visitorId?: string | null
  role: UserRole | 'guest'
  endpoint: string
  keys: { p256dh: string; auth: string }
  userAgent: string
  language?: 'en' | 'ar'
}): Promise<PushSubscriptionDoc> {
  const col = await getPushSubscriptionsCollection()
  const userObjId = params.userId ? toObjectId(params.userId) : undefined
  const now = new Date()
  const device = parseDeviceInfo(params.userAgent)

  const setFields: Record<string, any> = {
    role: params.role,
    endpoint: params.endpoint,
    keys: params.keys,
    device,
    ...(params.language ? { language: params.language } : {}),
    ...(params.visitorId ? { visitorId: params.visitorId } : {}),
    isActive: true,
    updatedAt: now,
  }

  if (userObjId) {
    setFields.userId = userObjId
  }

  await col.updateOne(
    { endpoint: params.endpoint },
    {
      $set: setFields,
      $setOnInsert: {
        createdAt: now,
      },
    },
    { upsert: true },
  )

  const doc = await col.findOne({ endpoint: params.endpoint })
  return doc!
}

/**
 * Links guest push subscriptions (matched by visitorId or endpoint) to an authenticated user
 * upon login or registration.
 */
export async function syncVisitorPushSubscriptions(params: {
  userId: string | ObjectId
  role: UserRole
  visitorId?: string | null
  endpoint?: string | null
}): Promise<number> {
  const conditions: Record<string, any>[] = []
  if (params.visitorId && params.visitorId.trim()) {
    conditions.push({ visitorId: params.visitorId.trim() })
  }
  if (params.endpoint && params.endpoint.trim()) {
    conditions.push({ endpoint: params.endpoint.trim() })
  }
  if (conditions.length === 0) return 0

  const col = await getPushSubscriptionsCollection()
  const userObjId = toObjectId(params.userId)

  const res = await col.updateMany(
    {
      $or: conditions,
      isActive: true,
    },
    {
      $set: {
        userId: userObjId,
        role: params.role,
        updatedAt: new Date(),
      },
    },
  )

  return res.modifiedCount
}

export async function removePushSubscription(params: {
  userId: string | ObjectId
  endpoint?: string
  subscriptionId?: string
}): Promise<number> {
  const col = await getPushSubscriptionsCollection()
  const userObjId = toObjectId(params.userId)

  if (params.subscriptionId && ObjectId.isValid(params.subscriptionId)) {
    const res = await col.deleteOne({
      _id: new ObjectId(params.subscriptionId),
      userId: userObjId,
    })
    return res.deletedCount
  }

  if (params.endpoint) {
    const res = await col.deleteOne({
      endpoint: params.endpoint,
      userId: userObjId,
    })
    return res.deletedCount
  }

  return 0
}

export async function getActiveSubscriptionsForUser(
  userId: string | ObjectId,
): Promise<PushSubscriptionDoc[]> {
  const col = await getPushSubscriptionsCollection()
  const userObjId = toObjectId(userId)
  return col
    .find({ userId: userObjId, isActive: true })
    .sort({ updatedAt: -1 })
    .toArray()
}

export async function getUserNotificationPreferences(
  userId: string | ObjectId,
): Promise<UserNotificationPreferences> {
  const usersCol = await getUsersCollection()
  const userObjId = toObjectId(userId)
  const user = await usersCol.findOne(
    { _id: userObjId },
    { projection: { notificationPreferences: 1 } },
  )

  return {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    ...(user?.notificationPreferences || {}),
  }
}

export async function updateUserNotificationPreferences(
  userId: string | ObjectId,
  updates: Partial<UserNotificationPreferences>,
): Promise<UserNotificationPreferences> {
  const usersCol = await getUsersCollection()
  const userObjId = toObjectId(userId)
  const current = await getUserNotificationPreferences(userObjId)

  const merged: UserNotificationPreferences = {
    pushEnabled:
      typeof updates.pushEnabled === 'boolean' ? updates.pushEnabled : current.pushEnabled,
    bookingNotifications:
      typeof updates.bookingNotifications === 'boolean'
        ? updates.bookingNotifications
        : current.bookingNotifications,
    consultationReminders:
      typeof updates.consultationReminders === 'boolean'
        ? updates.consultationReminders
        : current.consultationReminders,
    preferredLanguage:
      updates.preferredLanguage === 'en' || updates.preferredLanguage === 'ar'
        ? updates.preferredLanguage
        : current.preferredLanguage,
    updatedAt: new Date(),
  }

  await usersCol.updateOne(
    { _id: userObjId },
    { $set: { notificationPreferences: merged, updatedAt: new Date() } },
  )

  return merged
}
