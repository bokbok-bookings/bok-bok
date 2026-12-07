import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { syncVisitorPushSubscriptions } from '@/lib/push/subscriptions'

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
    const visitorId = typeof body?.visitorId === 'string' ? body.visitorId.trim() : undefined
    const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : undefined

    if (!visitorId && !endpoint) {
      return NextResponse.json({ success: true, syncedCount: 0 })
    }

    const syncedCount = await syncVisitorPushSubscriptions({
      userId: session.userId,
      role: session.role,
      visitorId,
      endpoint,
    })

    return NextResponse.json({
      success: true,
      syncedCount,
    })
  } catch (error: any) {
    console.error('[API /api/push/sync] Error:', error)
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to sync visitor push subscriptions' },
      { status: 500 },
    )
  }
}
