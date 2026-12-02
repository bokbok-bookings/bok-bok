'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  Crown,
  CreditCard,
  Check,
  AlertTriangle,
  Calendar,
  Receipt,
  History,
  Loader2,
  RotateCcw,
  XCircle,
  ShieldCheck,
  X,
  ExternalLink,
} from 'lucide-react'
import { useLanguage } from '@/lib/i18n/language-context'
import {
  PRO_PRICE_EGP,
  type ClientSubscriptionSummary,
} from '@/lib/subscriptions/entitlements'

interface InvoiceItem {
  _id: string
  reference: string
  kind: 'initial' | 'renewal' | 'card_update'
  amountEGP: number
  status: 'pending' | 'paid' | 'failed'
  attempt: number
  periodStart: string
  periodEnd: string
  failureReason?: string
  paidAt?: string
  createdAt: string
}

interface LogItem {
  _id: string
  event: string
  actor: string
  fromStatus?: string
  toStatus?: string
  amountEGP?: number
  message: string
  createdAt: string
}

export function BillingManager() {
  const { isAr, dir } = useLanguage()
  const searchParams = useSearchParams()
  const checkoutParam = searchParams.get('checkout')

  const [loading, setLoading] = useState(true)
  const [sub, setSub] = useState<ClientSubscriptionSummary | null>(null)
  const [invoices, setInvoices] = useState<InvoiceItem[]>([])
  const [logs, setLogs] = useState<LogItem[]>([])
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [checkoutModal, setCheckoutModal] = useState<{
    sessionUrl: string
    reference: string
    kind: 'initial' | 'card_update'
  } | null>(null)

  const loadSubscription = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard/subscription', { cache: 'no-store' })
      const json = await res.json()
      if (json?.success) {
        setSub(json.data)
        setInvoices(json.invoices || [])
        setLogs(json.logs || [])
      }
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadSubscription()
  }, [loadSubscription])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const payload = event.data
      if (!payload || payload.type !== 'BOKBOK_SUBSCRIPTION_CHECKOUT_DONE') return
      setCheckoutModal(null)
      setActionLoading(null)
      if (payload.status === 'success') {
        setMessage({
          type: 'success',
          text:
            payload.kind === 'card' || payload.kind === 'card_update'
              ? isAr
                ? 'تم تحديث بطاقة الدفع بنجاح وتم إلغاء حجز التحقق (1 ج.م) تلقائياً.'
                : 'Payment card updated successfully! The EGP 1 verification hold has been automatically released.'
              : isAr
                ? 'تم تفعيل اشتراك BokBok Pro بنجاح! يمكنك الآن تقديم خدماتك في الخليج والعالم.'
                : 'Your BokBok Pro subscription is now active! You can now sell across GCC & Global markets.',
        })
      } else {
        setMessage({
          type: 'error',
          text: isAr
            ? 'لم تكتمل عملية الدفع. لم يتم خصم أي مبلغ، يمكنك المحاولة مرة أخرى.'
            : 'Payment was not completed. No charge was applied — you can try again anytime.',
        })
      }
      loadSubscription()
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [isAr, loadSubscription])

  // Poll payment status while iframe modal is open so the modal closes automatically
  // without relying on Kashier's redirect (works on localhost and production alike).
  useEffect(() => {
    if (!checkoutModal?.reference) return
    let stopped = false
    const interval = setInterval(async () => {
      if (stopped) return
      try {
        const res = await fetch(
          `/api/dashboard/subscription/status?reference=${encodeURIComponent(checkoutModal.reference)}`,
          { cache: 'no-store' },
        )
        const json = await res.json()
        if (stopped || !json?.success) return
        if (json.status === 'paid') {
          stopped = true
          clearInterval(interval)
          const completedKind = checkoutModal.kind
          setCheckoutModal(null)
          setMessage({
            type: 'success',
            text:
              completedKind === 'card_update'
                ? isAr
                  ? 'تم تحديث بطاقة الدفع بنجاح وتم إلغاء حجز التحقق (1 ج.م) تلقائياً.'
                  : 'Payment card updated successfully! The EGP 1 verification hold has been automatically released.'
                : isAr
                  ? 'تم تفعيل اشتراك BokBok Pro بنجاح! يمكنك الآن تقديم خدماتك في الخليج والعالم.'
                  : 'Your BokBok Pro subscription is now active! You can now sell across GCC & Global markets.',
          })
          loadSubscription()
        } else if (json.status === 'failed') {
          stopped = true
          clearInterval(interval)
          setCheckoutModal(null)
          setMessage({
            type: 'error',
            text: isAr
              ? 'لم تكتمل عملية الدفع. لم يتم خصم أي مبلغ، يمكنك المحاولة مرة أخرى.'
              : 'Payment was not completed. No charge was applied — you can try again anytime.',
          })
          loadSubscription()
        }
      } catch {
        // Keep polling on transient network error
      }
    }, 2500)

    return () => {
      stopped = true
      clearInterval(interval)
    }
  }, [checkoutModal, isAr, loadSubscription])

  useEffect(() => {
    if (checkoutParam === 'success') {
      setMessage({
        type: 'success',
        text: isAr
          ? 'تم تفعيل اشتراك BokBok Pro بنجاح! يمكنك الآن تقديم خدماتك في الخليج والعالم.'
          : 'Your BokBok Pro subscription is now active! You can now sell across GCC & Global markets.',
      })
    } else if (checkoutParam === 'failed' || checkoutParam === 'error') {
      setMessage({
        type: 'error',
        text: isAr
          ? 'لم تكتمل عملية الدفع. لم يتم خصم أي مبلغ، يمكنك المحاولة مرة أخرى.'
          : 'Payment was not completed. No charge was applied — you can try again anytime.',
      })
    }
  }, [checkoutParam, isAr])

  const handleUpgrade = async () => {
    setActionLoading('checkout')
    setMessage(null)
    try {
      const res = await fetch('/api/dashboard/subscription/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ display: isAr ? 'ar' : 'en', embed: true }),
      })
      const json = await res.json()
      if (!res.ok || !json.success || !json.sessionUrl) {
        throw new Error(json.error || 'Could not start checkout')
      }
      setCheckoutModal({ sessionUrl: json.sessionUrl, reference: json.reference, kind: 'initial' })
      setActionLoading(null)
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message })
      setActionLoading(null)
    }
  }

  const handleUpdateCard = async () => {
    setActionLoading('card')
    setMessage(null)
    try {
      const res = await fetch('/api/dashboard/subscription/card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ display: isAr ? 'ar' : 'en', embed: true }),
      })
      const json = await res.json()
      if (!res.ok || !json.success || !json.sessionUrl) {
        throw new Error(json.error || 'Could not start card update')
      }
      setCheckoutModal({ sessionUrl: json.sessionUrl, reference: json.reference, kind: 'card_update' })
      setActionLoading(null)
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message })
      setActionLoading(null)
    }
  }

  const handleCancel = async () => {
    setActionLoading('cancel')
    setMessage(null)
    try {
      const res = await fetch('/api/dashboard/subscription/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: cancelReason }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not cancel subscription')
      }
      setCancelModalOpen(false)
      setCancelReason('')
      setMessage({
        type: 'success',
        text: isAr
          ? 'تم إلغاء التجديد التلقائي. ستستمر مميزات Pro حتى نهاية الفترة المدفوعة.'
          : 'Auto-renewal canceled. You keep full Pro access until the end of your current period.',
      })
      await loadSubscription()
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message })
    } finally {
      setActionLoading(null)
    }
  }

  const handleResume = async () => {
    setActionLoading('resume')
    setMessage(null)
    try {
      const res = await fetch('/api/dashboard/subscription/resume', { method: 'POST' })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not resume subscription')
      }
      setMessage({
        type: 'success',
        text: isAr
          ? 'تم استئناف اشتراك BokBok Pro بنجاح!'
          : 'Your BokBok Pro subscription has been resumed!',
      })
      await loadSubscription()
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message })
    } finally {
      setActionLoading(null)
    }
  }

  const formatDate = (iso?: string | null) => {
    if (!iso) return '—'
    return new Date(iso).toLocaleDateString(isAr ? 'ar-EG' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-7 w-7 animate-spin text-[#2855C5]" />
      </div>
    )
  }

  const isPro = Boolean(sub?.hasProAccess)
  const isCanceled = sub?.status === 'canceled' && sub.cancelAtPeriodEnd
  const isPastDue = sub?.status === 'past_due'

  return (
    <div className="space-y-6 max-w-5xl" dir={dir}>
      <div>
        <h1 className="text-2xl font-extrabold text-[#101F49]">
          {isAr ? 'الاشتراك والفواتير' : 'Subscription & Billing'}
        </h1>
        <p className="text-sm text-[#637084] mt-1">
          {isAr
            ? 'إدارة باقتك وبطاقة الدفع وسجل الفواتير.'
            : 'Manage your BokBok plan, saved payment card, and billing history.'}
        </p>
      </div>

      {message && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            message.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {message.text}
        </div>
      )}

      {isPastDue && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-primary">
                {isAr ? 'فشل تجديد الاشتراك' : 'Subscription renewal failed'}
              </p>
              <p className="text-xs text-primary/80 mt-0.5">
                {isAr
                  ? `مميزات Pro مستمرة خلال فترة السماح حتى ${formatDate(sub?.graceEndsAt)}. يرجى تحديث بطاقتك الآن.`
                  : `Your Pro access stays active during the grace window until ${formatDate(sub?.graceEndsAt)}. Please update your card now.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleUpdateCard}
            disabled={actionLoading === 'card'}
            className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-white hover:bg-primary/90 transition shrink-0"
          >
            {isAr ? 'تحديث البطاقة الآن' : 'Update Card Now'}
          </button>
        </div>
      )}

      {/* Current Plan Card */}
      <div className="grid gap-6 md:grid-cols-3">
        <div className="md:col-span-2 rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-12 w-12 items-center justify-center rounded-xl ${
                  isPro ? 'bg-primary text-accent' : 'bg-secondary text-primary'
                }`}
              >
                <Crown className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-extrabold text-[#101F49]">
                    {isPro ? 'BokBok Pro' : 'BokBok Hobby'}
                  </h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      isPro
                        ? isCanceled
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {isPro
                      ? isCanceled
                        ? isAr
                          ? 'ملغي — ساري حتى نهاية الفترة'
                          : 'Canceled — active until period end'
                        : isAr
                          ? 'نشط'
                          : 'Active'
                      : isAr
                        ? 'مجاني للأبد'
                        : 'Free forever'}
                  </span>
                </div>
                <p className="text-xs text-[#637084] mt-0.5">
                  {isPro
                    ? isAr
                      ? `${PRO_PRICE_EGP} ج.م / كل 30 يوم (شامل، بدون ضريبة إضافية)`
                      : `EGP ${PRO_PRICE_EGP} / 30 days (flat, no extra VAT)`
                    : isAr
                      ? 'السوق المصري فقط — التسعير بالجنيه المصري'
                      : 'Egypt market only — EGP pricing only'}
                </p>
              </div>
            </div>

            {isPro && sub?.currentPeriodEnd && (
              <div className="text-end">
                <p className="text-[11px] text-[#637084] flex items-center justify-end gap-1">
                  <Calendar className="h-3.5 w-3.5" />
                  {isCanceled
                    ? isAr
                      ? 'ينتهي في'
                      : 'Access ends on'
                    : isAr
                      ? 'التجديد القادم'
                      : 'Next renewal'}
                </p>
                <p className="text-sm font-bold text-[#101F49]">
                  {formatDate(sub.currentPeriodEnd)}
                </p>
                <p className="text-[11px] text-[#637084]">
                  {sub.daysRemaining} {isAr ? 'يوم متبقي' : 'days left'}
                </p>
              </div>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#F1F5F9]">
            {(isPro
              ? [
                  isAr ? 'الوصول لأسواق مصر والخليج والعالم' : 'Egypt, GCC & Global market access',
                  isAr ? 'تسعير بعملات متعددة' : 'Multi-currency service pricing',
                  isAr ? 'ظهور للعملاء الدوليين' : 'International customer visibility',
                  isAr ? 'عمولة 10% إحالة الخبير / 20% BokBok' : '10% expert-referred / 20% BokBok commission',
                ]
              : [
                  isAr ? 'السوق المصري فقط (EGP)' : 'Egypt market only (EGP)',
                  isAr ? 'إدارة الحجوزات الأساسية كاملة' : 'Full basic booking management',
                  isAr ? 'عمولة 10% إحالة الخبير / 20% BokBok' : '10% expert-referred / 20% BokBok commission',
                  isAr ? 'ترقية في أي وقت لفتح الخليج والعالم' : 'Upgrade anytime to unlock GCC & Global',
                ]
            ).map((feat, i) => (
              <div key={i} className="flex items-center gap-2 text-xs text-[#101F49]">
                <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>{feat}</span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {!isPro && (
              <button
                type="button"
                onClick={handleUpgrade}
                disabled={actionLoading === 'checkout'}
                className="inline-flex items-center gap-2 rounded-xl bg-accent hover:bg-accent-hover px-5 py-2.5 text-sm font-bold text-primary disabled:opacity-60 transition"
              >
                {actionLoading === 'checkout' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Crown className="h-4 w-4" />
                )}
                {isAr
                  ? `الترقية إلى Pro (${PRO_PRICE_EGP} ج.م / شهر)`
                  : `Upgrade to Pro (EGP ${PRO_PRICE_EGP}/mo)`}
              </button>
            )}

            {sub?.canResume && (
              <button
                type="button"
                onClick={handleResume}
                disabled={actionLoading === 'resume'}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60 transition"
              >
                {actionLoading === 'resume' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )}
                {isAr ? 'استئناف اشتراك Pro' : 'Resume Pro Subscription'}
              </button>
            )}

            {sub?.canCancel && (
              <button
                type="button"
                onClick={() => setCancelModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-xs font-bold text-red-600 hover:bg-red-50 transition"
              >
                <XCircle className="h-4 w-4" />
                {isAr ? 'إلغاء الاشتراك' : 'Cancel Subscription'}
              </button>
            )}
          </div>

          {!isPro && (
            <p className="text-[11px] text-[#637084] flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              {isAr
                ? `الاشتراك يتجدد تلقائياً بقيمة ${PRO_PRICE_EGP} ج.م كل 30 يوماً عبر Kashier ويمكنك الإلغاء في أي وقت.`
                : `Renews automatically at EGP ${PRO_PRICE_EGP} every 30 days via Kashier. Cancel anytime.`}
            </p>
          )}
        </div>

        {/* Saved Payment Method Card */}
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#101F49]">
              <CreditCard className="h-4 w-4 text-[#2855C5]" />
              {isAr ? 'بطاقة الدفع المحفوظة' : 'Saved Payment Card'}
            </div>

            {sub?.paymentMethod?.maskedCard ? (
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-1">
                <p className="text-xs font-bold text-[#101F49]">
                  {sub.paymentMethod.brand || 'Card'} • {sub.paymentMethod.maskedCard}
                </p>
                <p className="text-[11px] text-[#637084]">
                  {isAr ? 'محفوظة بأمان عبر Kashier' : 'Securely vaulted via Kashier'}
                </p>
              </div>
            ) : (
              <p className="text-xs text-[#637084]">
                {isAr
                  ? 'لا توجد بطاقة محفوظة حالياً.'
                  : 'No payment card saved on file yet.'}
              </p>
            )}
          </div>

          {isPro && (
            <button
              type="button"
              onClick={handleUpdateCard}
              disabled={actionLoading === 'card'}
              className="w-full rounded-xl border border-[#E2E8F0] px-4 py-2 text-xs font-bold text-[#101F49] hover:border-[#2855C5] hover:text-[#2855C5] disabled:opacity-60 transition"
            >
              {actionLoading === 'card'
                ? isAr
                  ? 'جاري التحويل...'
                  : 'Redirecting...'
                : isAr
                  ? 'تحديث البطاقة'
                  : 'Update Card'}
            </button>
          )}
        </div>
      </div>

      {/* Invoices Table */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-[#101F49]">
          <Receipt className="h-4 w-4 text-[#2855C5]" />
          {isAr ? 'سجل الفواتير' : 'Billing & Invoices'}
        </div>

        {invoices.length === 0 ? (
          <p className="text-xs text-[#637084] py-4">
            {isAr ? 'لا توجد فواتير بعد.' : 'No invoices yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#F1F5F9] text-[#637084] text-start">
                  <th className="py-2.5 text-start font-semibold">{isAr ? 'المرجع' : 'Reference'}</th>
                  <th className="py-2.5 text-start font-semibold">{isAr ? 'النوع' : 'Type'}</th>
                  <th className="py-2.5 text-start font-semibold">{isAr ? 'المبلغ' : 'Amount'}</th>
                  <th className="py-2.5 text-start font-semibold">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="py-2.5 text-start font-semibold">{isAr ? 'التاريخ' : 'Date'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {invoices.map((inv) => (
                  <tr key={inv._id}>
                    <td className="py-2.5 font-mono text-[11px] text-[#101F49]">{inv.reference}</td>
                    <td className="py-2.5 capitalize text-[#637084]">{inv.kind.replace('_', ' ')}</td>
                    <td className="py-2.5 font-bold text-[#101F49]">EGP {inv.amountEGP}</td>
                    <td className="py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          inv.status === 'paid'
                            ? 'bg-emerald-100 text-emerald-700'
                            : inv.status === 'failed'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-[#637084]">{formatDate(inv.paidAt || inv.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Activity Log */}
      {logs.length > 0 && (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-[#101F49]">
            <History className="h-4 w-4 text-[#2855C5]" />
            {isAr ? 'سجل نشاط الاشتراك' : 'Subscription Activity Log'}
          </div>
          <ul className="divide-y divide-[#F1F5F9] text-xs">
            {logs.slice(0, 15).map((log) => (
              <li key={log._id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[#101F49]">{log.message}</span>
                <span className="text-[11px] text-[#637084]">{formatDate(log.createdAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* In-Page Embedded Kashier Checkout Modal */}
      {checkoutModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-5"
          onClick={() => setCheckoutModal(null)}
        >
          <div
            className="w-full max-w-xl h-[86vh] max-h-[720px] flex flex-col rounded-2xl bg-white shadow-2xl border border-border overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-primary px-5 py-3.5 text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-accent" />
                  {checkoutModal.kind === 'card_update'
                    ? isAr
                      ? 'تحديث بطاقة الدفع'
                      : 'Update Payment Card'
                    : isAr
                      ? 'الاشتراك في BokBok Pro'
                      : 'Upgrade to BokBok Pro'}
                </h3>
                {checkoutModal.kind === 'card_update' && (
                  <p className="text-[11px] text-white/75 mt-0.5">
                    {isAr
                      ? 'حجز مؤقت بقيمة 1 ج.م للتحقق من البطاقة ويُلغى تلقائياً فوراً.'
                      : 'Temporary EGP 1 authorization hold — automatically voided once verified.'}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <a
                  href={checkoutModal.sessionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={isAr ? 'فتح في نافذة جديدة' : 'Open in new tab'}
                  className="rounded-lg p-1.5 text-white/75 hover:bg-white/15 hover:text-white transition"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setCheckoutModal(null)}
                  className="rounded-lg p-1.5 text-white/75 hover:bg-white/15 hover:text-white transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-white relative">
              <iframe
                src={checkoutModal.sessionUrl}
                title="Kashier Secure Checkout"
                className="w-full h-full border-0"
                sandbox="allow-forms allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                allow="payment *"
              />
            </div>
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {cancelModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setCancelModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-[#101F49]">
              {isAr ? 'تأكيد إلغاء باقة Pro' : 'Cancel BokBok Pro?'}
            </h3>
            <p className="text-xs text-[#637084] leading-relaxed">
              {isAr
                ? `ستستمر في الاستفادة من كافة مميزات Pro حتى ${formatDate(sub?.currentPeriodEnd)}. بعد ذلك سينتقل حسابك إلى باقة Hobby المجانية دون حذف أي خدمات أو أسعار دولية أو سجل حجوزات.`
                : `You will keep full Pro access until ${formatDate(sub?.currentPeriodEnd)}. After that, your account moves to Hobby (Egypt only). None of your services, international prices, or booking history will be deleted.`}
            </p>
            <textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              rows={2}
              placeholder={isAr ? 'سبب الإلغاء (اختياري)' : 'Reason for canceling (optional)'}
              className="w-full rounded-xl border border-[#E2E8F0] p-3 text-xs outline-none focus:border-[#2855C5]"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-xs font-bold text-[#637084]"
              >
                {isAr ? 'تراجع' : 'Keep Pro'}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                disabled={actionLoading === 'cancel'}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {actionLoading === 'cancel'
                  ? isAr
                    ? 'جاري الإلغاء...'
                    : 'Canceling...'
                  : isAr
                    ? 'تأكيد الإلغاء'
                    : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
