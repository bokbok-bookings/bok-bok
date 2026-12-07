import { NextResponse } from 'next/server'
import { getVapidPublicKey, isWebPushConfigured } from '@/lib/push/web-push'

export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json({
    success: true,
    configured: isWebPushConfigured(),
    vapidPublicKey: getVapidPublicKey() || null,
  })
}
