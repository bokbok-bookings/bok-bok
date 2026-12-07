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
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json(
        { success: false, error: 'Authentication required' },
        { status: 401 },
      )
    }

    if (!isWebPushConfigured()) {
      return NextResponse.json(
        { success: false, error: 'Push notifications are not configured on the server' },
        { status: 503 },
      )
    }

    const body = await request.json().catch(() => null)
    const validation = validatePushSubscriptionInput(body?.subscription || body)
    if (!validation.valid || !validation.endpoint || !validation.keys) {
      return NextResponse.json(
        { success: false, error: validation.error || 'Invalid subscription payload' },
        { status: 400 },
      )
    }

    const language: 'en' | 'ar' = body?.language === 'ar' ? 'ar' : 'en'
    const userAgent = request.headers.get('user-agent') || ''

    const saved = await upsertPushSubscription({
      userId: session.userId,
      role: session.role,
      endpoint: validation.endpoint,
      keys: validation.keys,
      userAgent,
      language,
    })

    // Ensure user's push preference is enabled when they explicitly subscribe
    await updateUserNotificationPreferences(session.userId, {
      pushEnabled: true,
      preferredLanguage: language,
    })

    return NextResponse.json({
      success: true,
      subscription: {
        id: saved._id?.toString(),
        endpoint: saved.endpoint,
        device: saved.device,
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
