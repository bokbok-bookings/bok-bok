import 'server-only'
import * as webpush from 'web-push'
import { getPushSubscriptionsCollection, type PushSubscriptionDoc } from '@/lib/db'

let vapidConfigured = false

export function getVapidPublicKey(): string {
  return (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '').trim()
}

export function isWebPushConfigured(): boolean {
  const publicKey = getVapidPublicKey()
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim()
  return Boolean(publicKey && privateKey)
}

function ensureVapidInitialized(): boolean {
  if (vapidConfigured) return true
  const publicKey = getVapidPublicKey()
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim()
  const subject = (
    process.env.VAPID_SUBJECT ||
    'mailto:bookings@bokboknetwork.com'
  ).trim()

  if (!publicKey || !privateKey) {
    return false
  }

  webpush.setVapidDetails(subject, publicKey, privateKey)
  vapidConfigured = true
  return true
}

export interface WebPushPayload {
  title: string
  body: string
  url: string
  icon?: string
  badge?: string
  tag?: string
  type?: string
  bookingId?: string
  dir?: 'ltr' | 'rtl' | 'auto'
  lang?: 'en' | 'ar'
  requireInteraction?: boolean
}

export interface PushSendResult {
  success: boolean
  expired?: boolean
  statusCode?: number
  error?: string
}

/**
 * Sends a Web Push message to a single stored subscription.
 * Automatically removes expired / permanently invalid endpoints (HTTP 404 or 410).
 */
export async function sendWebPushToSubscription(
  sub: PushSubscriptionDoc,
  payload: WebPushPayload,
): Promise<PushSendResult> {
  if (!ensureVapidInitialized()) {
    return { success: false, error: 'Web Push VAPID keys are not configured' }
  }

  try {
    const response = await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
        },
      },
      JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url,
        icon: payload.icon || '/icons/icon-192x192.png',
        badge: payload.badge || '/icons/badge-72x72.png',
        tag: payload.tag,
        type: payload.type,
        bookingId: payload.bookingId,
        dir: payload.dir || 'auto',
        lang: payload.lang || 'en',
        requireInteraction: payload.requireInteraction ?? false,
      }),
      {
        TTL: 60 * 60 * 12, // 12 hours
        urgency: 'high',
      },
    )

    // Update lastUsedAt asynchronously without blocking
    if (sub._id) {
      const col = await getPushSubscriptionsCollection()
      col
        .updateOne({ _id: sub._id }, { $set: { lastUsedAt: new Date() } })
        .catch(() => {})
    }

    return {
      success: true,
      statusCode: response.statusCode,
    }
  } catch (err: any) {
    const statusCode = Number(err?.statusCode || 0)

    // 404 Not Found or 410 Gone means the subscription is permanently invalid / unsubscribed
    if (statusCode === 404 || statusCode === 410) {
      try {
        const col = await getPushSubscriptionsCollection()
        await col.deleteOne({ endpoint: sub.endpoint })
      } catch (cleanupErr) {
        console.warn('[WebPush] Failed to clean up expired subscription:', cleanupErr)
      }
      return {
        success: false,
        expired: true,
        statusCode,
        error: 'Subscription expired and removed',
      }
    }

    console.error('[WebPush] Delivery error:', statusCode, err?.message || err)
    return {
      success: false,
      statusCode: statusCode || undefined,
      error: err?.message || 'Push delivery failed',
    }
  }
}
