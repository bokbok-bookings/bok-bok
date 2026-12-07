import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import {
  ATTRIBUTION_COOKIE_NAME,
  ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
  parseAttributionCookie,
  serializeAttributionCookie,
  recordAttributionTouch,
  normalizeReferralKey,
} from '@/lib/services/commission'

function applyReferralAttributionCookie(
  request: NextRequest,
  response: NextResponse,
  strippedPath: string,
) {
  const nowMs = Date.now()
  const rawCookie = request.cookies.get(ATTRIBUTION_COOKIE_NAME)?.value
  const currentMap = parseAttributionCookie(rawCookie, nowMs)

  const refParam = normalizeReferralKey(request.nextUrl.searchParams.get('ref'))
  if (refParam) {
    const { map, changed } = recordAttributionTouch(currentMap, [refParam], 'e', nowMs)
    if (changed) {
      response.cookies.set(ATTRIBUTION_COOKIE_NAME, serializeAttributionCookie(map, nowMs), {
        path: '/',
        maxAge: ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
      })
    }
    return
  }

  // Organic visit to /experts/[slug] without ?ref= records platform first-touch if not yet attributed
  const expertMatch = strippedPath.match(/^\/experts\/([^/?#]+)$/)
  if (expertMatch?.[1]) {
    const expertSlug = normalizeReferralKey(decodeURIComponent(expertMatch[1]))
    if (expertSlug) {
      const { map, changed } = recordAttributionTouch(currentMap, [expertSlug], 'p', nowMs)
      if (changed) {
        response.cookies.set(ATTRIBUTION_COOKIE_NAME, serializeAttributionCookie(map, nowMs), {
          path: '/',
          maxAge: ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
          httpOnly: true,
          sameSite: 'lax',
          secure: process.env.NODE_ENV === 'production',
        })
      }
    }
  }
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl

  // Ignore static assets, internal files, api routes, offline fallback, and files with extensions
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/fonts') ||
    pathname === '/offline' ||
    pathname.includes('.')
  ) {
    return NextResponse.next()
  }

  const isArPath = pathname === '/ar' || pathname.startsWith('/ar/')
  const cookieLang = request.cookies.get('bok_lang')?.value
  const mockCountryCookie = request.cookies.get('bok_mock_country')?.value
  const persistedCountryCookie = request.cookies.get('bok_country')?.value
  const vercelCountry = request.headers.get('x-vercel-ip-country') || request.headers.get('x-country')
  const detectedCountry =
    mockCountryCookie ||
    vercelCountry ||
    persistedCountryCookie ||
    'EG'

  // 1. If path is /ar or starts with /ar/: rewrite to stripped path
  if (isArPath) {
    const strippedPath = pathname === '/ar' ? '/' : pathname.replace(/^\/ar/, '') || '/'
    const url = request.nextUrl.clone()
    url.pathname = strippedPath

    const requestHeaders = new Headers(request.headers)
    requestHeaders.set('x-bok-lang', 'ar')
    requestHeaders.set('x-bok-country', detectedCountry)

    const response = NextResponse.rewrite(url, {
      request: {
        headers: requestHeaders,
      },
    })

    if (cookieLang !== 'ar') {
      response.cookies.set('bok_lang', 'ar', { path: '/', maxAge: 31536000, sameSite: 'lax' })
    }
    if (persistedCountryCookie !== detectedCountry) {
      response.cookies.set('bok_country', detectedCountry, { path: '/', maxAge: 31536000, sameSite: 'lax' })
    }
    applyReferralAttributionCookie(request, response, strippedPath)
    return response
  }

  // 2. If cookie explicitly says 'ar' and user visited a non-/ar path directly:
  // Redirect to /ar path to keep Arabic active and visible in the URL
  if (cookieLang === 'ar') {
    const targetUrl = request.nextUrl.clone()
    targetUrl.pathname = pathname === '/' ? '/ar' : `/ar${pathname}`
    const redirectResponse = NextResponse.redirect(targetUrl)
    applyReferralAttributionCookie(request, redirectResponse, pathname)
    return redirectResponse
  }

  // 3. Default English path
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-bok-lang', 'en')
  requestHeaders.set('x-bok-country', detectedCountry)

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  })

  if (persistedCountryCookie !== detectedCountry) {
    response.cookies.set('bok_country', detectedCountry, { path: '/', maxAge: 31536000, sameSite: 'lax' })
  }

  applyReferralAttributionCookie(request, response, pathname)
  return response
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)',
  ],
}
