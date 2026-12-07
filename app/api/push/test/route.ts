import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { notificationService } from '@/lib/notifications/service'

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

    const body = await request.json().catch(() => ({}))
    const lang: 'en' | 'ar' = body?.language === 'ar' ? 'ar' : 'en'
    const customTitle = typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : ''
    const customBody = typeof body?.body === 'string' ? body.body.trim().slice(0, 240) : ''

    const targetUrl =
      session.role === 'expert' || session.role === 'admin'
        ? '/dashboard/bookings'
        : '/account'

    const result = await notificationService.send({
      userId: session.userId,
      type: 'TEST_NOTIFICATION',
      title: customTitle || (lang === 'ar' ? 'إشعار تجريبي من Bok Bok' : 'Bok Bok Test Notification'),
      body:
        customBody ||
        (lang === 'ar'
          ? 'تم تفعيل الإشعارات بنجاح! ستصلك تحديثات الحجوزات والتذكيرات هنا.'
          : 'Push notifications are active! You will receive booking updates and reminders here.'),
      url: targetUrl,
      language: lang,
      ignorePreferences: true,
    })

    if (result.deliveredCount === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            result.reason ||
            'No active subscribed devices found. Please enable push notifications on your phone first.',
          result,
        },
        { status: 400 },
      )
    }

    return NextResponse.json({
      success: true,
      deliveredCount: result.deliveredCount,
      failedCount: result.failedCount,
    })
  } catch (error: any) {
    console.error('[API /api/push/test] Error:', error)
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to send test notification' },
      { status: 500 },
    )
  }
}
