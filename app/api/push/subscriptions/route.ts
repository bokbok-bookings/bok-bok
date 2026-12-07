import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { getVapidPublicKey, isWebPushConfigured } from '@/lib/push/web-push'
import {
  getActiveSubscriptionsForUser,
  getUserNotificationPreferences,
  removePushSubscription,
} from '@/lib/push/subscriptions'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json(
        { success: false, error: 'Authentication required' },
        { status: 401 },
      )
    }

    const [subscriptions, preferences] = await Promise.all([
      getActiveSubscriptionsForUser(session.userId),
      getUserNotificationPreferences(session.userId),
    ])

    return NextResponse.json({
      success: true,
      configured: isWebPushConfigured(),
      vapidPublicKey: getVapidPublicKey() || null,
      preferences,
      subscriptions: subscriptions.map((sub) => ({
        id: sub._id?.toString(),
        endpoint: sub.endpoint,
        device: sub.device,
        language: sub.language || 'en',
        lastUsedAt: sub.lastUsedAt || null,
        createdAt: sub.createdAt,
        updatedAt: sub.updatedAt,
      })),
    })
  } catch (error: any) {
    console.error('[API /api/push/subscriptions GET] Error:', error)
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to load push subscriptions' },
      { status: 500 },
    )
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json(
        { success: false, error: 'Authentication required' },
        { status: 401 },
      )
    }

    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id') || undefined
    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Subscription id query parameter is required' },
        { status: 400 },
      )
    }

    const deletedCount = await removePushSubscription({
      userId: session.userId,
      subscriptionId: id,
    })

    return NextResponse.json({
      success: true,
      removed: deletedCount > 0,
    })
  } catch (error: any) {
    console.error('[API /api/push/subscriptions DELETE] Error:', error)
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to delete device subscription' },
      { status: 500 },
    )
  }
}
