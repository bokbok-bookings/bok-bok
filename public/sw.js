/* eslint-disable no-restricted-globals */
// Bok Bok Progressive Web App Service Worker
// Scope: '/'
// Safe static caching + Web Push Notifications + Branded Offline Fallback

const CACHE_VERSION = 'bokbok-pwa-v1'
const STATIC_CACHE = `${CACHE_VERSION}-static`
const OFFLINE_URL = '/offline'

const PRECACHE_URLS = [
  OFFLINE_URL,
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/badge-72x72.png',
]

// Paths that must NEVER be cached (sensitive, authenticated, dynamic, or transactional)
const NEVER_CACHE_PREFIXES = [
  '/api/',
  '/dashboard',
  '/expert-dashboard',
  '/account',
  '/admin',
  '/checkout',
  '/bookings',
  '/login',
  '/signup',
  '/onboarding',
  '/forgot-password',
  '/reset-password',
  '/ar/dashboard',
  '/ar/expert-dashboard',
  '/ar/account',
  '/ar/admin',
  '/ar/checkout',
  '/ar/bookings',
  '/ar/login',
  '/ar/signup',
  '/ar/onboarding',
]

const STATIC_CACHE_PREFIXES = [
  '/_next/static/',
  '/icons/',
  '/fonts/',
]

function isNeverCachePath(pathname) {
  return NEVER_CACHE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix)
  )
}

function isStaticAssetPath(pathname) {
  return STATIC_CACHE_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

function resolveSafeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '/'
  try {
    const parsed = new URL(rawUrl, self.location.origin)
    if (parsed.origin !== self.location.origin) {
      return '/'
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return '/'
  }
}

// ---------------------------------------------------------------------------
// Lifecycle: Install & Activate
// ---------------------------------------------------------------------------
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
          )
        )
      )
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('bokbok-pwa-') && key !== STATIC_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

// ---------------------------------------------------------------------------
// Fetch Handler: Strict network-first for navigation, cache-first for static
// ---------------------------------------------------------------------------
self.addEventListener('fetch', (event) => {
  const { request } = event

  // Only handle GET requests over http(s)
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Never intercept Next.js RSC / flight requests or API routes
  if (
    request.headers.get('RSC') === '1' ||
    request.headers.has('Next-Router-State-Tree') ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/sw.js'
  ) {
    return
  }

  // 1. Page navigations: always go to network; show branded /offline only if offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(STATIC_CACHE)
        const offlineResp = await cache.match(OFFLINE_URL)
        if (offlineResp) return offlineResp
        return new Response(
          '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline | Bok Bok</title></head><body style="font-family:system-ui,sans-serif;background:#F8FAFC;color:#142D4E;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center"><div><h1 style="margin:0 0 8px">You are offline</h1><p style="margin:0 0 16px;color:#64748B">Please check your internet connection and try again.</p><button onclick="location.reload()" style="background:#142D4E;color:#fff;border:none;border-radius:10px;padding:10px 20px;font-weight:600;cursor:pointer">Retry</button></div></body></html>',
          {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          }
        )
      })
    )
    return
  }

  // 2. Never cache sensitive paths
  if (isNeverCachePath(url.pathname)) {
    return
  }

  // 3. Static assets only (immutable Next chunks, fonts, PWA icons): cache-first
  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request)
        if (cached) return cached
        const networkResponse = await fetch(request)
        if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
          cache.put(request, networkResponse.clone()).catch(() => {})
        }
        return networkResponse
      })
    )
  }
})

// ---------------------------------------------------------------------------
// Web Push Notification Handler
// ---------------------------------------------------------------------------
self.addEventListener('push', (event) => {
  if (!event.data) return

  let payload = {}
  try {
    payload = event.data.json()
  } catch {
    payload = {
      title: 'Bok Bok',
      body: event.data.text() || 'You have a new update on Bok Bok.',
    }
  }

  const title = payload.title || 'Bok Bok'
  const safeUrl = resolveSafeUrl(payload.url || '/')

  const options = {
    body: payload.body || '',
    icon: payload.icon || '/icons/icon-192x192.png',
    badge: payload.badge || '/icons/badge-72x72.png',
    tag: payload.tag || undefined,
    renotify: Boolean(payload.tag),
    requireInteraction: Boolean(payload.requireInteraction),
    vibrate: [120, 60, 120],
    dir: payload.dir || 'auto',
    lang: payload.lang || 'en',
    data: {
      url: safeUrl,
      type: payload.type || 'GENERAL',
      bookingId: payload.bookingId || undefined,
      dateOfArrival: Date.now(),
    },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

// ---------------------------------------------------------------------------
// Notification Click Handler
// ---------------------------------------------------------------------------
self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const targetPath = resolveSafeUrl(event.notification?.data?.url || '/')
  const fullTargetUrl = new URL(targetPath, self.location.origin).href

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            try {
              if ('navigate' in client && client.url !== fullTargetUrl) {
                await client.navigate(fullTargetUrl)
              }
            } catch {
              // Some mobile browsers restrict navigate(); focus still brings app to front
            }
            return client.focus()
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(fullTargetUrl)
        }
        return null
      })
  )
})
