'use client'

import React, { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { Bell, X, Loader2, CheckCircle2 } from 'lucide-react'
import { useLanguage } from '@/lib/i18n/language-context'

const VISITOR_ID_KEY = 'bokbok_visitor_id'
const SYNCED_USER_KEY = 'bokbok_push_synced_user'
const DISMISS_STORAGE_KEY = 'bokbok_push_prompt_dismissed_at'
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

function getOrCreateVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_ID_KEY)
    if (existing && existing.length >= 8) return existing

    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `v_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`
    localStorage.setItem(VISITOR_ID_KEY, generated)
    return generated
  } catch {
    return `v_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

export function PushPromptBanner() {
  const pathname = usePathname() || '/'
  const { isAr, dir, locale } = useLanguage()

  const [visible, setVisible] = useState(false)
  const [subscribing, setSubscribing] = useState(false)
  const [done, setDone] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [vapidKey, setVapidKey] = useState<string | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return

    const supported =
      'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    if (!supported) return

    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const run = async () => {
      try {
        const visitorId = getOrCreateVisitorId()
        const reg = await navigator.serviceWorker.getRegistration('/')
        const existingSub = await reg?.pushManager?.getSubscription()

        // 1. If user is logged in, automatically sync any guest subscription to their account
        try {
          const authRes = await fetch('/api/auth/me', { cache: 'no-store' })
          const authData = await authRes.json()
          const loggedInUserId = authData?.success ? authData?.user?.userId || authData?.user?._id : null

          if (loggedInUserId && (existingSub || visitorId)) {
            const syncSignature = `${loggedInUserId}:${existingSub?.endpoint || visitorId}`
            const lastSynced = sessionStorage.getItem(SYNCED_USER_KEY)
            if (lastSynced !== syncSignature) {
              await fetch('/api/push/sync', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  visitorId,
                  endpoint: existingSub?.endpoint || undefined,
                }),
              }).catch(() => {})
              sessionStorage.setItem(SYNCED_USER_KEY, syncSignature)
            }
          }
        } catch {
          // ignore auth sync failure
        }

        // 2. Skip showing prompt on auth/offline pages, or if already subscribed/decided
        const normalized = pathname.replace(/^\/ar(?=\/|$)/, '') || '/'
        if (
          normalized === '/login' ||
          normalized === '/signup' ||
          normalized === '/offline' ||
          normalized === '/forgot-password' ||
          normalized === '/reset-password'
        ) {
          return
        }

        if (existingSub || Notification.permission !== 'default') return

        // Respect 7-day snooze if user dismissed recently
        try {
          const dismissedAt = Number(localStorage.getItem(DISMISS_STORAGE_KEY) || 0)
          if (dismissedAt && Date.now() - dismissedAt < DISMISS_COOLDOWN_MS) {
            return
          }
        } catch {
          // ignore
        }

        // Fetch public VAPID config (works for both guests and logged-in users)
        const cfgRes = await fetch('/api/push/config', { cache: 'no-store' })
        const cfgData = await cfgRes.json()
        if (!cfgData?.success || !cfgData?.configured) return

        const key = cfgData.vapidPublicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
        if (!key || cancelled) return

        setVapidKey(key)
        timer = setTimeout(() => {
          if (!cancelled) setVisible(true)
        }, 2500)
      } catch {
        // silent fail
      }
    }

    run()

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [pathname])

  const handleDismiss = () => {
    setVisible(false)
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()))
    } catch {
      // ignore
    }
  }

  const handleEnable = async () => {
    if (!vapidKey) return
    setSubscribing(true)
    setErrorMsg(null)

    try {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') {
        handleDismiss()
        return
      }

      let registration = await navigator.serviceWorker.getRegistration('/')
      if (!registration) {
        registration = await navigator.serviceWorker.register('/sw.js', {
          scope: '/',
          updateViaCache: 'none',
        })
      }
      await navigator.serviceWorker.ready

      let subscription = await registration.pushManager.getSubscription()
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource,
        })
      }

      const visitorId = getOrCreateVisitorId()
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: subscription.toJSON(),
          visitorId,
          language: isAr ? 'ar' : 'en',
        }),
      })

      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not enable notifications')
      }

      setDone(true)
      setTimeout(() => {
        setVisible(false)
      }, 2200)
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          locale(
            'Could not enable notifications. Try again from your settings.',
            'تعذر تفعيل الإشعارات. يمكنك المحاولة من الإعدادات.',
          ),
      )
    } finally {
      setSubscribing(false)
    }
  }

  if (!visible) return null

  return (
    <div
      dir={dir}
      className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:end-5 sm:bottom-5 z-50 sm:w-[380px] animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      <div className="rounded-2xl bg-[#142D4E] text-white shadow-2xl border border-white/10 p-4 sm:p-5">
        {done ? (
          <div className="flex items-center gap-3 py-1">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
              <CheckCircle2 className="size-5" />
            </div>
            <div>
              <p className="text-sm font-bold">
                {locale('Notifications Enabled!', 'تم تفعيل الإشعارات!')}
              </p>
              <p className="text-xs text-white/75">
                {locale(
                  'You will now receive updates and booking alerts right on this device.',
                  'ستصلك التحديثات وتنبيهات الحجوزات مباشرة على هذا الجهاز.',
                )}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#FCAD35] text-[#142D4E]">
                  <Bell className="size-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold leading-snug">
                    {locale('Stay Updated with Bok Bok', 'ابقَ على اطلاع مع Bok Bok')}
                  </h3>
                  <p className="text-xs text-white/80 mt-0.5 leading-relaxed">
                    {locale(
                      'Enable push notifications for instant booking confirmations, updates, and reminders.',
                      'فعّل الإشعارات الفورية لتصلك تأكيدات الحجوزات والتحديثات وتذكيرات الجلسات.',
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDismiss}
                aria-label={locale('Close', 'إغلاق')}
                className="rounded-lg p-1 text-white/60 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {errorMsg && (
              <p className="text-xs text-amber-300 bg-white/10 rounded-lg px-3 py-2">
                {errorMsg}
              </p>
            )}

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={handleEnable}
                disabled={subscribing}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#FCAD35] px-4 py-2.5 text-xs font-bold text-[#142D4E] hover:bg-[#ECA025] disabled:opacity-60 transition cursor-pointer"
              >
                {subscribing ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Bell className="size-3.5" />
                )}
                {subscribing
                  ? locale('Enabling...', 'جاري التفعيل...')
                  : locale('Enable Notifications', 'تفعيل الإشعارات')}
              </button>

              <button
                type="button"
                onClick={handleDismiss}
                disabled={subscribing}
                className="rounded-xl border border-white/20 px-3.5 py-2.5 text-xs font-semibold text-white/85 hover:bg-white/10 transition cursor-pointer"
              >
                {locale('Later', 'لاحقاً')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
