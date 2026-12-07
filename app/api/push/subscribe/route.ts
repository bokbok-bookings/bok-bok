import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { isWebPushConfigured } from '@/lib/push/web-push'
import {
  upsertPushSubscription,
  updateUserNotificationPreferences,
  validatePushSubscriptionInput,
} from '@/lib/push/subscriptions'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    if (!isWebPushConfigured()) {
      return NextResponse.json(
        { success: false, error: 'Push notifications are not configured on the server' },
        { status: 503 },
      )
    }

    const session = await getSession()
    const body = await request.json().catch(() => null)
    const validation = validatePushSubscriptionInput(body?.subscription || body)
    if (!validation.valid || !validation.endpoint || !validation.keys) {
      return NextResponse.json(
        { success: false, error: validation.error || 'Invalid subscription payload' },
        { status: 400 },
      )
    }

    const rawVisitorId = typeof body?.visitorId === 'string' ? body.visitorId.trim() : ''
    const visitorId =
      rawVisitorId.length >= 8 && rawVisitorId.length <= 120 ? rawVisitorId : undefined

    if (!session?.userId && !visitorId) {
      return NextResponse.json(
        { success: false, error: 'Authentication or a valid visitorId is required' },
        { status: 400 },
      )
    }

    const language: 'en' | 'ar' = body?.language === 'ar' ? 'ar' : 'en'
    const userAgent = request.headers.get('user-agent') || ''

    const saved = await upsertPushSubscription({
      userId: session?.userId || null,
      visitorId: visitorId || null,
      role: session?.role || 'guest',
      endpoint: validation.endpoint,
      keys: validation.keys,
      userAgent,
      language,
    })

    // Ensure logged-in user's push preference is enabled when they explicitly subscribe
    if (session?.userId) {
      await updateUserNotificationPreferences(session.userId, {
        pushEnabled: true,
        preferredLanguage: language,
      })
    }

    return NextResponse.json({
      success: true,
      mode: session?.userId ? 'authenticated' : 'guest',
      subscription: {
        id: saved._id?.toString(),
        endpoint: saved.endpoint,
        device: saved.device,
        role: saved.role,
        language: saved.language,
        createdAt: saved.createdAt,
        updatedAt: saved.updatedAt,
      },
    })
  } catch (error: any) {
    console.error('[API /api/push/subscribe] Error:', error)
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to save push subscription' },
      { status: 500 },
    )
  }
}
