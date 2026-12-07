'use client'

import React, { useCallback, useEffect, useState } from 'react'
import {
  Bell,
  Send,
  Users,
  Smartphone,
  UserCheck,
  Briefcase,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react'
import { NotificationSettingsCard } from '@/components/notifications/notification-settings-card'

interface BroadcastLog {
  id: string
  title: string
  body: string
  url: string
  status: 'sent' | 'skipped' | 'failed'
  deliveredCount: number
  failedCount: number
  reason: string | null
  createdAt: string
}

interface PushStats {
  totalDevices: number
  uniqueUsers: number
  clients: number
  experts: number
  admins: number
  guests: number
}

const URL_PRESETS = [
  { label: 'Home (/)', value: '/' },
  { label: 'Experts (/experts)', value: '/experts' },
  { label: 'Customer Bookings (/account)', value: '/account' },
  { label: 'Expert Bookings (/dashboard/bookings)', value: '/dashboard/bookings' },
]

export default function AdminNotificationsPage() {
  const [loading, setLoading] = useState(true)
  const [configured, setConfigured] = useState(true)
  const [stats, setStats] = useState<PushStats>({
    totalDevices: 0,
    uniqueUsers: 0,
    clients: 0,
    experts: 0,
    admins: 0,
    guests: 0,
  })
  const [logs, setLogs] = useState<BroadcastLog[]>([])

  const [audience, setAudience] = useState<'all' | 'clients' | 'experts' | 'admins' | 'guests' | 'email'>('all')
  const [targetEmail, setTargetEmail] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [titleAr, setTitleAr] = useState('')
  const [bodyAr, setBodyAr] = useState('')
  const [url, setUrl] = useState('/')

  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/notifications', { cache: 'no-store' })
      const data = await res.json()
      if (data.success) {
        setConfigured(Boolean(data.configured))
        if (data.stats) setStats(data.stats)
        if (Array.isArray(data.recentBroadcasts)) setLogs(data.recentBroadcasts)
      }
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault()
    setFeedback(null)

    if (!title.trim() || !body.trim()) {
      setFeedback({ type: 'error', text: 'Please enter both a notification title and message.' })
      return
    }

    if (audience === 'email' && !targetEmail.trim()) {
      setFeedback({ type: 'error', text: 'Please enter the target user email address.' })
      return
    }

    setSending(true)
    try {
      const res = await fetch('/api/admin/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audience,
          targetEmail: audience === 'email' ? targetEmail.trim() : undefined,
          title: title.trim(),
          body: body.trim(),
          titleAr: titleAr.trim() || undefined,
          bodyAr: bodyAr.trim() || undefined,
          url: url.trim() || '/',
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to send notification')
      }

      setFeedback({
        type: 'success',
        text: `Notification sent! Delivered to ${data.deliveredCount} of ${data.targetedDevices} device(s) across ${data.targetedUsers} user(s).${
          data.expiredRemoved ? ` Cleaned up ${data.expiredRemoved} expired subscription(s).` : ''
        }`,
      })
      setTitle('')
      setBody('')
      setTitleAr('')
      setBodyAr('')
      await loadData()
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Could not send push notification.',
      })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#142D4E] flex items-center gap-2.5">
            <Bell className="size-6 text-[#FCAD35]" />
            Push Notifications & Broadcasts
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Send manual push notifications to all subscribed phones, customers, experts, or a specific user.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-bold text-[#142D4E] hover:bg-[#F8FAFC] disabled:opacity-50 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Stats
        </button>
      </div>

      {/* Server Config Warning */}
      {!loading && !configured && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-center gap-3">
          <AlertTriangle className="size-5 shrink-0 text-amber-600" />
          <span>
            Web Push VAPID keys are not configured in this environment. Add{' '}
            <code className="font-mono font-bold">NEXT_PUBLIC_VAPID_PUBLIC_KEY</code> and{' '}
            <code className="font-mono font-bold">VAPID_PRIVATE_KEY</code> in Vercel Environment Variables.
          </span>
        </div>
      )}

      {/* Subscriber Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4 shadow-xs">
          <div className="flex items-center justify-between text-[#64748B] text-xs font-semibold">
            <span>Active Devices</span>
            <Smartphone className="size-4 text-[#142D4E]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#142D4E]">{stats.totalDevices}</p>
        </div>

        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4 shadow-xs">
          <div className="flex items-center justify-between text-[#64748B] text-xs font-semibold">
            <span>Total Subscribers</span>
            <Users className="size-4 text-[#142D4E]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#142D4E]">{stats.uniqueUsers}</p>
        </div>

        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4 shadow-xs">
          <div className="flex items-center justify-between text-[#64748B] text-xs font-semibold">
            <span>Customers</span>
            <UserCheck className="size-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#142D4E]">{stats.clients}</p>
        </div>

        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4 shadow-xs">
          <div className="flex items-center justify-between text-[#64748B] text-xs font-semibold">
            <span>Experts</span>
            <Briefcase className="size-4 text-[#FCAD35]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#142D4E]">{stats.experts}</p>
        </div>

        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4 shadow-xs">
          <div className="flex items-center justify-between text-[#64748B] text-xs font-semibold">
            <span>Guests</span>
            <Users className="size-4 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#142D4E]">{stats.guests}</p>
        </div>
      </div>

      {/* Broadcast Composer */}
      <form
        onSubmit={handleSendBroadcast}
        className="rounded-2xl bg-white border border-[#E2E8F0] shadow-xs p-5 sm:p-6 space-y-5"
      >
        <div className="pb-3 border-b border-[#E2E8F0]">
          <h2 className="text-lg font-bold text-[#142D4E]">Send Manual Push Notification</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Delivers immediately to every subscribed Android, iOS (installed PWA), and desktop browser in the selected audience.
          </p>
        </div>

        {feedback && (
          <div
            className={`rounded-xl px-4 py-3 text-sm font-medium border flex items-start gap-2.5 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="size-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="size-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Audience Selector */}
        <div className="space-y-2">
          <label className="block text-xs font-bold uppercase tracking-wider text-[#64748B]">
            Target Audience
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
            {(
              [
                { id: 'all', label: `All (${stats.uniqueUsers})` },
                { id: 'clients', label: `Customers (${stats.clients})` },
                { id: 'experts', label: `Experts (${stats.experts})` },
                { id: 'guests', label: `Guests (${stats.guests})` },
                { id: 'admins', label: `Admins (${stats.admins})` },
                { id: 'email', label: 'Specific Email' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAudience(opt.id)}
                className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer ${
                  audience === opt.id
                    ? 'bg-[#142D4E] text-white border-[#142D4E]'
                    : 'bg-[#F8FAFC] text-[#142D4E] border-[#E2E8F0] hover:bg-[#F1F5F9]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {audience === 'email' && (
          <div>
            <label className="block text-xs font-bold text-[#142D4E] mb-1.5">
              User Email Address
            </label>
            <input
              type="email"
              required
              value={targetEmail}
              onChange={(e) => setTargetEmail(e.target.value)}
              placeholder="user@example.com"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#142D4E] focus:bg-white focus:border-[#142D4E] outline-none"
            />
          </div>
        )}

        {/* English Content */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
              English Message (Required)
            </h3>
            <div>
              <label className="block text-xs font-semibold text-[#142D4E] mb-1">Title</label>
              <input
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. New verified experts on Bok Bok!"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#142D4E] focus:bg-white focus:border-[#142D4E] outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#142D4E] mb-1">Message Body</label>
              <textarea
                rows={3}
                required
                maxLength={300}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write a concise, clear message for users' lock screens..."
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#142D4E] focus:bg-white focus:border-[#142D4E] outline-none"
              />
            </div>
          </div>

          {/* Arabic Content (Optional) */}
          <div className="space-y-3" dir="rtl">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
              الرسالة بالعربية (اختياري — تُرسل للأجهزة العربية)
            </h3>
            <div>
              <label className="block text-xs font-semibold text-[#142D4E] mb-1">العنوان</label>
              <input
                type="text"
                maxLength={120}
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                placeholder="مثال: خبراء جدد معتمدون على Bok Bok!"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#142D4E] focus:bg-white focus:border-[#142D4E] outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#142D4E] mb-1">نص الإشعار</label>
              <textarea
                rows={3}
                maxLength={300}
                value={bodyAr}
                onChange={(e) => setBodyAr(e.target.value)}
                placeholder="اكتب رسالة قصيرة وواضحة تظهر على شاشة الهاتف..."
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#142D4E] focus:bg-white focus:border-[#142D4E] outline-none"
              />
            </div>
          </div>
        </div>

        {/* Target Click URL */}
        <div className="space-y-2">
          <label className="block text-xs font-bold text-[#142D4E]">
            Page to Open When Tapped (Relative URL)
          </label>
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="/"
            className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#142D4E] font-mono focus:bg-white focus:border-[#142D4E] outline-none"
          />
          <div className="flex flex-wrap gap-1.5">
            {URL_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                onClick={() => setUrl(preset.value)}
                className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#475569] hover:border-[#142D4E] hover:text-[#142D4E] cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={sending || !configured || stats.totalDevices === 0}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#142D4E] px-6 py-3 text-sm font-bold text-white hover:bg-[#142D4E]/90 disabled:opacity-50 transition cursor-pointer shadow-xs"
          >
            {sending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Send className="size-4 text-[#FCAD35]" />
            )}
            {sending ? 'Sending Broadcast...' : 'Send Push Notification'}
          </button>
        </div>
      </form>

      {/* Admin's Own Device Subscription Card (for quick phone setup & testing) */}
      <NotificationSettingsCard />

      {/* Recent Broadcast History */}
      <section className="rounded-2xl bg-white border border-[#E2E8F0] shadow-xs p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-[#142D4E]">Recent Manual Broadcasts</h2>

        {logs.length === 0 ? (
          <p className="text-xs text-[#64748B]">No manual push broadcasts sent yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B] uppercase tracking-wider">
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 pr-4">Title & Message</th>
                  <th className="py-2.5 pr-4">Audience</th>
                  <th className="py-2.5 pr-4">URL</th>
                  <th className="py-2.5">Delivery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-3 pr-4 whitespace-nowrap text-[#64748B]">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 pr-4 max-w-xs">
                      <p className="font-bold text-[#142D4E]">{log.title}</p>
                      <p className="text-[#64748B] truncate">{log.body}</p>
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap font-semibold text-[#142D4E]">
                      {log.reason?.replace(/^audience:/, '') || 'all'}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[#475569]">{log.url}</td>
                    <td className="py-3 whitespace-nowrap">
                      <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-bold text-emerald-700">
                        {log.deliveredCount} sent
                      </span>
                      {log.failedCount > 0 && (
                        <span className="ml-1.5 inline-flex items-center rounded-full bg-red-50 border border-red-200 px-2 py-0.5 font-bold text-red-700">
                          {log.failedCount} failed
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
