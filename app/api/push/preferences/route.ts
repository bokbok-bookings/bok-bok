import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import {
  getUserNotificationPreferences,
  updateUserNotificationPreferences,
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

    const preferences = await getUserNotificationPreferences(session.userId)
    return NextResponse.json({ success: true, preferences })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to fetch preferences' },
      { status: 500 },
    )
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json(
        { success: false, error: 'Authentication required' },
        { status: 401 },
      )
    }

    const body = await request.json().catch(() => ({}))
    const preferences = await updateUserNotificationPreferences(session.userId, {
      pushEnabled: typeof body.pushEnabled === 'boolean' ? body.pushEnabled : undefined,
      bookingNotifications:
        typeof body.bookingNotifications === 'boolean' ? body.bookingNotifications : undefined,
      consultationReminders:
        typeof body.consultationReminders === 'boolean' ? body.consultationReminders : undefined,
      preferredLanguage:
        body.preferredLanguage === 'en' || body.preferredLanguage === 'ar'
          ? body.preferredLanguage
          : undefined,
    })

    return NextResponse.json({ success: true, preferences })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to update preferences' },
      { status: 500 },
    )
  }
}
