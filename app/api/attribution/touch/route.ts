import { NextResponse } from 'next/server'
import {
  ATTRIBUTION_COOKIE_NAME,
  ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
  readAttributionMapFromCookieHeader,
  serializeAttributionCookie,
  recordAttributionTouch,
  normalizeReferralKey,
} from '@/lib/services/commission'

export const dynamic = 'force-dynamic'

/**
 * POST /api/attribution/touch
 * Syncs expert referral (`?ref=...`) or organic platform first-touch for a service/expert
 * across both `expertSlug` and `expertId` keys inside the 30-day HttpOnly `bok_refs` cookie.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const expertSlug = normalizeReferralKey(body.expertSlug)
    const expertId = normalizeReferralKey(body.expertId)
    const refParam = normalizeReferralKey(body.ref)

    const expertKeys = [expertSlug, expertId].filter(Boolean)
    if (expertKeys.length === 0) {
      return NextResponse.json({ ok: true, updated: false })
    }

    const nowMs = Date.now()
    const currentMap = readAttributionMapFromCookieHeader(request.headers.get('cookie'), nowMs)

    const isMatchingRef = Boolean(refParam && expertKeys.includes(refParam))
    const touchSource: 'e' | 'p' = isMatchingRef ? 'e' : 'p'

    const { map, changed } = recordAttributionTouch(currentMap, expertKeys, touchSource, nowMs)
    const response = NextResponse.json({ ok: true, updated: changed, source: touchSource })

    if (changed) {
      response.cookies.set(ATTRIBUTION_COOKIE_NAME, serializeAttributionCookie(map, nowMs), {
        path: '/',
        maxAge: ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
      })
    }

    return response
  } catch {
    return NextResponse.json({ ok: false }, { status: 200 })
  }
}
