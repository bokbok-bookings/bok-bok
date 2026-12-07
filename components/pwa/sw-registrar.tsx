'use client'

import { useEffect } from 'react'

export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!('serviceWorker' in navigator)) return

    const isSecureContext =
      window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1'

    if (!isSecureContext) return

    let registration: ServiceWorkerRegistration | undefined

    const register = async () => {
      try {
        registration = await navigator.serviceWorker.register('/sw.js', {
          scope: '/',
          updateViaCache: 'none',
        })

        // Gently check for SW updates when app regains visibility
        const handleVisibilityChange = () => {
          if (document.visibilityState === 'visible') {
            registration?.update().catch(() => {})
          }
        }
        document.addEventListener('visibilitychange', handleVisibilityChange)

        return () => {
          document.removeEventListener('visibilitychange', handleVisibilityChange)
        }
      } catch (err) {
        if (process.env.NODE_ENV === 'development') {
          console.warn('[PWA] Service worker registration skipped:', err)
        }
      }
    }

    let cleanup: (() => void) | undefined
    register().then((fn) => {
      cleanup = fn
    })

    return () => {
      cleanup?.()
    }
  }, [])

  return null
}
