import { NextResponse } from 'next/server'
import { isCronAuthorized } from '@/lib/cron/auth'
import { processSubscriptionCycle } from '@/lib/subscriptions/cron'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function handleCron(request: Request) {
  try {
    const authorized = await isCronAuthorized(request)
    if (!authorized) {
      return NextResponse.json({ success: false, error: 'Unauthorized cron access' }, { status: 401 })
    }

    const result = await processSubscriptionCycle()
    return NextResponse.json({
      success: true,
      result,
    })
  } catch (error: any) {
    console.error('[Subscription Cron Error]:', error)
    return NextResponse.json(
      { success: false, error: error.message || 'Subscription cron failed' },
      { status: 500 },
    )
  }
}

export async function GET(request: Request) {
  return handleCron(request)
}

export async function POST(request: Request) {
  return handleCron(request)
}
