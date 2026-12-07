import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { removePushSubscription } from '@/lib/push/subscriptions'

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
    const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : undefined
    const subscriptionId = typeof body?.id === 'string' ? body.id.trim() : undefined

    if (!endpoint && !subscriptionId) {
      return NextResponse.json(
        { success: false, error: 'endpoint or id is required' },
        { status: 400 },
      )
    }

    const deletedCount = await removePushSubscription({
      userId: session.userId,
      endpoint,
      subscriptionId,
    })

    return NextResponse.json({
      success: true,
      removed: deletedCount > 0,
    })
  } catch (error: any) {
    console.error('[API /api/push/unsubscribe] Error:', error)
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to unsubscribe' },
      { status: 500 },
    )
  }
}
