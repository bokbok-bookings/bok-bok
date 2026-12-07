'use client'

import React, { useCallback, useEffect, useState } from 'react'
import {
  Bell,
  BellOff,
  CheckCircle2,
  AlertTriangle,
  Smartphone,
  Monitor,
  Tablet,
  Trash2,
  Send,
  Share,
  PlusSquare,
  Loader2,
} from 'lucide-react'
import { useLanguage } from '@/lib/i18n/language-context'

interface SubscribedDevice {
  id: string
  endpoint: string
  device: {
    browser: string
    os: string
    deviceType: 'mobile' | 'tablet' | 'desktop'
    label: string
  }
  language: 'en' | 'ar'
  lastUsedAt: string | null
  createdAt: string
  updatedAt: string
}

interface NotificationPreferences {
  pushEnabled: boolean
  bookingNotifications: boolean
  consultationReminders: boolean
  preferredLanguage?: 'en' | 'ar'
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

export function NotificationSettingsCard() {
  const { isAr, dir, locale } = useLanguage()

  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const [savingPrefs, setSavingPrefs] = useState(false)

  const [isSupported, setIsSupported] = useState(false)
  const [isIOS, setIsIOS] = useState(false)
  const [isStandalone, setIsStandalone] = useState(false)
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default')
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null)

  const [serverConfigured, setServerConfigured] = useState(true)
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null)
  const [devices, setDevices] = useState<SubscribedDevice[]>([])
  const [prefs, setPrefs] = useState<NotificationPreferences>({
    pushEnabled: true,
    bookingNotifications: true,
    consultationReminders: true,
  })

  const [testTitle, setTestTitle] = useState('')
  const [testBody, setTestBody] = useState('')
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const loadServerState = useCallback(async () => {
    try {
      const res = await fetch('/api/push/subscriptions', { cache: 'no-store' })
      const data = await res.json()
      if (data.success) {
        setServerConfigured(Boolean(data.configured))
        setVapidPublicKey(data.vapidPublicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null)
        setDevices(Array.isArray(data.subscriptions) ? data.subscriptions : [])
        if (data.preferences) {
          setPrefs(data.preferences)
        }
      }
    } catch {
      // ignore network error
    }
  }, [])

  const inspectBrowserState = useCallback(async () => {
    if (typeof window === 'undefined') return

    const ios =
      /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as unknown as { MSStream?: unknown }).MSStream
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true

    setIsIOS(ios)
    setIsStandalone(standalone)

    const supported =
      'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    setIsSupported(supported)

    if (!supported) {
      setPermission('unsupported')
      return
    }

    setPermission(Notification.permission)

    try {
      const registration = await navigator.serviceWorker.getRegistration('/')
      const sub = await registration?.pushManager?.getSubscription()
      setCurrentEndpoint(sub?.endpoint || null)
    } catch {
      setCurrentEndpoint(null)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([loadServerState(), inspectBrowserState()]).finally(() => {
      if (active) setLoading(false)
    })
    return () => {
      active = false
    }
  }, [loadServerState, inspectBrowserState])

  const handleEnablePush = async () => {
    setFeedback(null)

    if (!isSupported) {
      setFeedback({
        type: 'error',
        text: locale(
          'Push notifications are not supported in this browser. On iPhone, add Bok Bok to your Home Screen first.',
          'الإشعارات الفورية غير مدعومة في هذا المتصفح. على iPhone، أضف Bok Bok إلى الشاشة الرئيسية أولاً.',
        ),
      })
      return
    }

    const publicKey = vapidPublicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
    if (!publicKey) {
      setFeedback({
        type: 'error',
        text: locale(
          'Push notifications are not yet configured on the server (missing VAPID key).',
          'لم يتم تهيئة الإشعارات الفورية على الخادم بعد.',
        ),
      })
      return
    }

    setBusy(true)
    try {
      const perm = await Notification.requestPermission()
      setPermission(perm)

      if (perm !== 'granted') {
        setFeedback({
          type: 'error',
          text:
            perm === 'denied'
              ? locale(
                  'Notifications are blocked in your browser settings. Please allow notifications for Bok Bok and try again.',
                  'الإشعارات محظورة في إعدادات المتصفح. يرجى السماح بالإشعارات لـ Bok Bok والمحاولة مجدداً.',
                )
              : locale(
                  'Notification permission was dismissed. Click Enable Notifications whenever you are ready.',
                  'تم تجاهل طلب الإذن. اضغط تفعيل الإشعارات عندما تكون مستعداً.',
                ),
        })
        return
      }

      // Ensure service worker is registered and active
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
          applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
        })
      }

      const serialized = subscription.toJSON()
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: serialized,
          language: isAr ? 'ar' : 'en',
        }),
      })

      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to register device')
      }

      setCurrentEndpoint(subscription.endpoint)
      await loadServerState()
      setFeedback({
        type: 'success',
        text: locale(
          'Push notifications enabled on this device!',
          'تم تفعيل الإشعارات الفورية على هذا الجهاز بنجاح!',
        ),
      })
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text:
          err?.message ||
          locale('Could not enable push notifications.', 'تعذر تفعيل الإشعارات الفورية.'),
      })
    } finally {
      setBusy(false)
    }
  }

  const handleDisableCurrentDevice = async () => {
    setFeedback(null)
    setBusy(true)
    try {
      const registration = await navigator.serviceWorker.getRegistration('/')
      const sub = await registration?.pushManager?.getSubscription()
      const endpoint = sub?.endpoint || currentEndpoint

      if (sub) {
        await sub.unsubscribe().catch(() => {})
      }

      if (endpoint) {
        await fetch('/api/push/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint }),
        })
      }

      setCurrentEndpoint(null)
      await loadServerState()
      setFeedback({
        type: 'success',
        text: locale(
          'Push notifications disabled for this device.',
          'تم إيقاف الإشعارات الفورية على هذا الجهاز.',
        ),
      })
    } catch {
      setFeedback({
        type: 'error',
        text: locale('Failed to disable notifications.', 'تعذر إيقاف الإشعارات.'),
      })
    } finally {
      setBusy(false)
    }
  }

  const handleRemoveDevice = async (device: SubscribedDevice) => {
    setFeedback(null)
    try {
      const res = await fetch(`/api/push/subscriptions?id=${encodeURIComponent(device.id)}`, {
        method: 'DELETE',
      })
      if (!res.ok) throw new Error('Failed')

      if (device.endpoint === currentEndpoint) {
        const registration = await navigator.serviceWorker.getRegistration('/')
        const sub = await registration?.pushManager?.getSubscription()
        await sub?.unsubscribe().catch(() => {})
        setCurrentEndpoint(null)
      }

      await loadServerState()
    } catch {
      setFeedback({
        type: 'error',
        text: locale('Could not remove device.', 'تعذر إزالة الجهاز.'),
      })
    }
  }

  const handlePreferenceToggle = async (
    key: 'pushEnabled' | 'bookingNotifications' | 'consultationReminders',
    value: boolean,
  ) => {
    const previous = prefs
    setPrefs({ ...prefs, [key]: value })
    setSavingPrefs(true)
    setFeedback(null)
    try {
      const res = await fetch('/api/push/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          [key]: value,
          preferredLanguage: isAr ? 'ar' : 'en',
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        setPrefs(previous)
        throw new Error(data.error || 'Failed to save preferences')
      }
      if (data.preferences) setPrefs(data.preferences)
    } catch {
      setPrefs(previous)
      setFeedback({
        type: 'error',
        text: locale('Could not save notification preferences.', 'تعذر حفظ تفضيلات الإشعارات.'),
      })
    } finally {
      setSavingPrefs(false)
    }
  }

  const handleSendTest = async () => {
    setFeedback(null)
    setTesting(true)
    try {
      const res = await fetch('/api/push/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: testTitle.trim() || undefined,
          body: testBody.trim() || undefined,
          language: isAr ? 'ar' : 'en',
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to send test notification')
      }
      setFeedback({
        type: 'success',
        text: locale(
          `Test notification sent to ${data.deliveredCount} device(s)!`,
          `تم إرسال إشعار تجريبي إلى ${data.deliveredCount} جهاز بنجاح!`,
        ),
      })
      setTestTitle('')
      setTestBody('')
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text:
          err?.message ||
          locale(
            'Could not send test notification. Make sure at least one device is subscribed.',
            'تعذر إرسال الإشعار التجريبي. تأكد من تفعيل الإشعارات على جهاز واحد على الأقل.',
          ),
      })
    } finally {
      setTesting(false)
    }
  }

  const isCurrentDeviceSubscribed = Boolean(
    currentEndpoint && devices.some((d) => d.endpoint === currentEndpoint),
  )

  const renderDeviceIcon = (type: SubscribedDevice['device']['deviceType']) => {
    if (type === 'mobile') return <Smartphone className="size-4 text-[#142D4E]" />
    if (type === 'tablet') return <Tablet className="size-4 text-[#142D4E]" />
    return <Monitor className="size-4 text-[#142D4E]" />
  }

  const permissionBadge = () => {
    if (permission === 'granted') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="size-3.5" />
          {locale('Allowed', 'مسموح')}
        </span>
      )
    }
    if (permission === 'denied') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 border border-red-200 px-3 py-1 text-xs font-semibold text-red-700">
          <AlertTriangle className="size-3.5" />
          {locale('Blocked in Browser', 'محظور من المتصفح')}
        </span>
      )
    }
    if (permission === 'unsupported') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-semibold text-amber-800">
          <AlertTriangle className="size-3.5" />
          {locale('Not Supported Here', 'غير مدعوم هنا')}
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
        <BellOff className="size-3.5" />
        {locale('Not Enabled', 'غير مفعل')}
      </span>
    )
  }

  return (
    <section
      dir={dir}
      className="rounded-2xl bg-white border border-[#E2E8F0] shadow-xs p-5 sm:p-6 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#142D4E] text-[#FCAD35]">
            <Bell className="size-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#142D4E]">
              {locale('Push Notifications & Mobile Alerts', 'الإشعارات الفورية وتنبيهات الهاتف')}
            </h2>
            <p className="text-xs sm:text-sm text-[#64748B]">
              {locale(
                'Receive instant booking updates, reschedules, and reminders directly on your phone.',
                'استقبل تحديثات الحجوزات وتعديلات المواعيد والتذكيرات مباشرة على هاتفك.',
              )}
            </p>
          </div>
        </div>
        <div className="shrink-0">{permissionBadge()}</div>
      </div>

      {/* iOS Safari Install Hint */}
      {isIOS && !isStandalone && (
        <div className="rounded-xl bg-[#142D4E]/5 border border-[#142D4E]/15 p-4 text-xs sm:text-sm text-[#142D4E] space-y-1.5">
          <p className="font-bold flex items-center gap-2">
            <Smartphone className="size-4 text-[#FCAD35]" />
            {locale('Using iPhone or iPad?', 'تستخدم iPhone أو iPad؟')}
          </p>
          <p className="text-[#475569] leading-relaxed">
            {locale(
              'Apple requires Bok Bok to be installed on your Home Screen before enabling push notifications: tap the Share button',
              'يتطلب نظام iOS تثبيت Bok Bok على الشاشة الرئيسية قبل تفعيل الإشعارات: اضغط على زر المشاركة',
            )}{' '}
            <Share className="inline size-3.5 mx-0.5 align-text-bottom" />{' '}
            {locale('in Safari, then choose "Add to Home Screen"', 'في Safari ثم اختر "إضافة إلى الشاشة الرئيسية"')}{' '}
            <PlusSquare className="inline size-3.5 mx-0.5 align-text-bottom" />
            {locale(', and open Bok Bok from your Home Screen.', ' وافتح Bok Bok من الشاشة الرئيسية.')}
          </p>
        </div>
      )}

      {/* Server configuration warning */}
      {!loading && !serverConfigured && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900">
          {locale(
            'Web Push VAPID keys are not configured in this environment yet.',
            'لم يتم ضبط مفاتيح VAPID للإشعارات في هذه البيئة بعد.',
          )}
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-medium border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Enable / Disable Current Device Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4">
        <div>
          <p className="text-sm font-bold text-[#142D4E]">
            {isCurrentDeviceSubscribed
              ? locale('This device is subscribed', 'هذا الجهاز مشترك في الإشعارات')
              : locale('Enable notifications on this device', 'تفعيل الإشعارات على هذا الجهاز')}
          </p>
          <p className="text-xs text-[#64748B] mt-0.5">
            {isCurrentDeviceSubscribed
              ? locale(
                  'You will receive push alerts even when Bok Bok is closed.',
                  'ستصلك الإشعارات حتى عندما يكون تطبيق Bok Bok مغلقاً.',
                )
              : locale(
                  'Click below to grant permission and connect this phone or browser.',
                  'اضغط أدناه لمنح الإذن وربط هذا الهاتف أو المتصفح بحسابك.',
                )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isCurrentDeviceSubscribed ? (
            <button
              type="button"
              onClick={handleDisableCurrentDevice}
              disabled={busy || loading}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <BellOff className="size-4" />}
              {locale('Disable on This Device', 'إيقاف على هذا الجهاز')}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleEnablePush}
              disabled={busy || loading || !serverConfigured}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#142D4E] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-[#142D4E]/90 disabled:opacity-50 cursor-pointer"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Bell className="size-4 text-[#FCAD35]" />}
              {locale('Enable Notifications', 'تفعيل الإشعارات')}
            </button>
          )}
        </div>
      </div>

      {/* Preferences Toggles */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
          {locale('Notification Preferences', 'تفضيلات الإشعارات')}
        </h3>

        <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] p-3.5 cursor-pointer hover:bg-[#F8FAFC]">
          <div>
            <p className="text-sm font-semibold text-[#142D4E]">
              {locale('Booking Notifications', 'إشعارات الحجوزات')}
            </p>
            <p className="text-xs text-[#64748B]">
              {locale(
                'New bookings, confirmations, reschedules, cancellations, and meeting link updates.',
                'الحجوزات الجديدة، التأكيدات، إعادة الجدولة، الإلغاء، وتحديثات رابط الجلسة.',
              )}
            </p>
          </div>
          <input
            type="checkbox"
            checked={prefs.bookingNotifications}
            disabled={savingPrefs || loading}
            onChange={(e) => handlePreferenceToggle('bookingNotifications', e.target.checked)}
            className="size-4 accent-[#142D4E] cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] p-3.5 cursor-pointer hover:bg-[#F8FAFC]">
          <div>
            <p className="text-sm font-semibold text-[#142D4E]">
              {locale('Consultation Reminders', 'تذكيرات الجلسات الاستشارية')}
            </p>
            <p className="text-xs text-[#64748B]">
              {locale(
                'Upcoming session alerts before your consultation starts.',
                'تنبيهات قبل بدء جلستك الاستشارية القادمة.',
              )}
            </p>
          </div>
          <input
            type="checkbox"
            checked={prefs.consultationReminders}
            disabled={savingPrefs || loading}
            onChange={(e) => handlePreferenceToggle('consultationReminders', e.target.checked)}
            className="size-4 accent-[#142D4E] cursor-pointer"
          />
        </label>
      </div>

      {/* Connected Devices */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
            {locale('Subscribed Devices', 'الأجهزة المتصلة')} ({devices.length})
          </h3>
        </div>

        {loading ? (
          <div className="text-xs text-[#64748B] py-2">
            {locale('Loading devices...', 'جاري تحميل الأجهزة...')}
          </div>
        ) : devices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] p-4 text-xs text-[#64748B] text-center">
            {locale(
              'No devices subscribed yet. Enable notifications on your phone or browser above.',
              'لا توجد أجهزة مشتركة بعد. قم بتفعيل الإشعارات على هاتفك أو متصفحك أعلاه.',
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {devices.map((d) => {
              const isThisDevice = d.endpoint === currentEndpoint
              return (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white border border-[#E2E8F0]">
                      {renderDeviceIcon(d.device.deviceType)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-[#142D4E] truncate flex items-center gap-2">
                        <span>{d.device.label}</span>
                        {isThisDevice && (
                          <span className="rounded-full bg-[#FCAD35]/25 px-2 py-0.5 text-[10px] font-bold text-[#142D4E]">
                            {locale('This device', 'هذا الجهاز')}
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        {locale('Added', 'أضيف')}{' '}
                        {new Date(d.createdAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-US')}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveDevice(d)}
                    title={locale('Remove device', 'إزالة الجهاز')}
                    className="rounded-lg p-1.5 text-[#64748B] hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Send Test Push Notification from Dashboard to Phone */}
      <div className="rounded-xl border border-[#142D4E]/15 bg-[#142D4E]/[0.03] p-4 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[#142D4E]">
            {locale('Send Test Notification to Your Devices', 'إرسال إشعار تجريبي إلى أجهزتك')}
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            {locale(
              'Test push delivery immediately from your dashboard to every subscribed phone on this account.',
              'اختبر وصول الإشعارات الفورية مباشرة من لوحة التحكم إلى جميع الهواتف المشتركة على هذا الحساب.',
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            value={testTitle}
            onChange={(e) => setTestTitle(e.target.value)}
            placeholder={locale('Title (optional)', 'العنوان (اختياري)')}
            maxLength={120}
            className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs sm:text-sm text-[#142D4E] focus:outline-none focus:border-[#142D4E]"
          />
          <input
            type="text"
            value={testBody}
            onChange={(e) => setTestBody(e.target.value)}
            placeholder={locale('Message (optional)', 'نص الرسالة (اختياري)')}
            maxLength={240}
            className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs sm:text-sm text-[#142D4E] focus:outline-none focus:border-[#142D4E]"
          />
        </div>

        <button
          type="button"
          onClick={handleSendTest}
          disabled={testing || loading || devices.length === 0}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FCAD35] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#142D4E] hover:bg-[#ECA025] disabled:opacity-50 transition cursor-pointer"
        >
          {testing ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          {testing
            ? locale('Sending...', 'جاري الإرسال...')
            : locale('Send Test Notification', 'إرسال إشعار تجريبي')}
        </button>
      </div>
    </section>
  )
}
