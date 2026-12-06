'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { Share2, Check, RefreshCw, TrendingUp, Users, Briefcase, DollarSign } from 'lucide-react'
import {
  buildExpertReferralUrl,
  DEFAULT_EXPERT_REFERRAL_PERCENT,
  DEFAULT_PLATFORM_PERCENT,
} from '@/lib/services/commission'
import { useLanguage } from '@/lib/i18n/language-context'

type RangeKey = '7d' | '30d' | '90d' | 'all'

interface EarningsAnalyticsViewProps {
  mode: 'admin' | 'expert'
  expertSlug?: string
  expertId?: string
}

function formatEGP(amount: number, isAr = false): string {
  const formatted = new Intl.NumberFormat(isAr ? 'ar-EG' : 'en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount || 0)
  return isAr ? `${formatted} ج.م` : `${formatted} EGP`
}

export function EarningsAnalyticsView({
  mode,
  expertSlug,
  expertId,
}: EarningsAnalyticsViewProps) {
  const { isAr } = useLanguage()
  const [range, setRange] = useState<RangeKey>('all')
  const [selectedExpertId, setSelectedExpertId] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [data, setData] = useState<any>(null)
  const [copiedRef, setCopiedRef] = useState(false)

  const loadAnalytics = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ range })
      if (mode === 'admin' && selectedExpertId) {
        params.set('expertId', selectedExpertId)
      }
      const res = await fetch(`/api/analytics/earnings?${params.toString()}`)
      const json = await res.json()
      if (json.success) {
        setData(json)
      } else {
        setError(json.error || 'Failed to load analytics')
      }
    } catch (err: any) {
      setError(err?.message || 'Network error while loading analytics')
    } finally {
      setLoading(false)
    }
  }, [mode, range, selectedExpertId])

  useEffect(() => {
    loadAnalytics()
  }, [loadAnalytics])

  const resolvedExpertSlug = data?.expert?.slug || expertSlug || expertId || ''

  const handleCopyProfileRefLink = () => {
    if (typeof window === 'undefined' || !resolvedExpertSlug) return
    const url = buildExpertReferralUrl({
      origin: window.location.origin,
      path: `/experts/${resolvedExpertSlug}`,
      expertSlugOrId: resolvedExpertSlug,
    })
    navigator.clipboard.writeText(url)
    setCopiedRef(true)
    setTimeout(() => setCopiedRef(false), 2500)
  }

  const summary = data?.summary || {
    totalGrossSalesEGP: 0,
    bokBokNetProfitEGP: 0,
    expertNetProfitEGP: 0,
    effectiveTakeRatePercent: 0,
    totalReferralSavedEGP: 0,
    totalRefundedEGP: 0,
    totalPendingPipelineEGP: 0,
    paidBookingsCount: 0,
    freeConfirmedCount: 0,
    pendingBookingsCount: 0,
    refundedBookingsCount: 0,
  }

  const split = data?.sourceSplit || {
    platform: { bookingsCount: 0, grossSalesEGP: 0, bokBokNetProfitEGP: 0, expertNetProfitEGP: 0 },
    expert_referral: {
      bookingsCount: 0,
      grossSalesEGP: 0,
      bokBokNetProfitEGP: 0,
      expertNetProfitEGP: 0,
      referralSavedEGP: 0,
    },
  }

  const totalSalesForBar = Math.max(
    1,
    (split.platform.grossSalesEGP || 0) + (split.expert_referral.grossSalesEGP || 0),
  )
  const referralSharePct =
    summary.totalGrossSalesEGP > 0
      ? Math.round(((split.expert_referral.grossSalesEGP || 0) / totalSalesForBar) * 100)
      : 0
  const marketplaceSharePct =
    summary.totalGrossSalesEGP > 0 ? Math.max(0, 100 - referralSharePct) : 0

  const monthlyTrend: Array<{
    month: string
    grossSalesEGP: number
    bokBokNetProfitEGP: number
    expertNetProfitEGP: number
    bookingsCount: number
  }> = data?.monthlyTrend || []

  const maxMonthGross = Math.max(1, ...monthlyTrend.map((m) => m.grossSalesEGP))

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[#E2E8F0] pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#2855C5]">
            {mode === 'admin'
              ? 'Platform Revenue & Take-Rate Intelligence'
              : isAr
                ? 'تقارير المبيعات وصافي الأرباح'
                : 'Earnings & Attribution Analytics'}
          </span>
          <h1 className="mt-0.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#14243b]">
            {mode === 'admin'
              ? 'Sales & Bok Bok Net Profit'
              : isAr
                ? 'المبيعات وصافي الربح'
                : 'Sales & Net Profit'}
          </h1>
          <p className="mt-1 text-xs text-[#637084]">
            {mode === 'admin'
              ? 'Realized sales (normalized to EGP), net platform commission retained after refunds, and attribution split across services & experts.'
              : isAr
                ? 'إجمالي مبيعاتك المحققة وصافي أرباحك بعد خصم عمولة المنصة وأي مبالغ مستردة.'
                : 'Realized gross sales, your net profit after platform commission & refunds, and direct-link fee savings.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'admin' && Array.isArray(data?.expertsFilterList) && data.expertsFilterList.length > 0 && (
            <select
              value={selectedExpertId}
              onChange={(e) => setSelectedExpertId(e.target.value)}
              className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#14243b] outline-none focus:border-[#2855C5]"
            >
              <option value="">All Experts ({data.expertsFilterList.length})</option>
              {data.expertsFilterList.map((ex: any) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1">
            {(
              [
                { id: '7d', label: isAr ? '7 أيام' : '7D' },
                { id: '30d', label: isAr ? '30 يوم' : '30D' },
                { id: '90d', label: isAr ? '90 يوم' : '90D' },
                { id: 'all', label: isAr ? 'الكل' : 'All Time' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  range === opt.id
                    ? 'bg-[#14243b] text-white'
                    : 'text-[#637084] hover:text-[#14243b]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadAnalytics}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-bold text-[#14243b] hover:border-[#14243b] disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Expert Referral Link Banner (Expert Mode) */}
      {mode === 'expert' && resolvedExpertSlug && (
        <div className="rounded-3xl border border-[#2855C5]/25 bg-[#E8EFFF]/60 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#14243b]">
              {isAr
                ? 'شارك رابطك الشخصي واحتفظ بعمولة الإحالة المخفضة (نافذة تتبع 30 يوماً)'
                : 'Share Your Direct Referral Link (30-Day Attribution Window)'}
            </p>
            <p className="text-[11px] text-[#637084] leading-relaxed max-w-2xl">
              {isAr
                ? `أي عميل يزور ملفك أو خدماتك عبر رابط الإحالة الخاص بك ويحجز خلال 30 يوماً يُحتسب تلقائياً كإحالة مباشرة منك (${DEFAULT_EXPERT_REFERRAL_PERCENT}% عمولة افتراضياً مقابل ${DEFAULT_PLATFORM_PERCENT}% لاكتشاف المنصة).`
                : `Clients who open your profile or service using your ?ref= link are attributed to you for 30 days—even if they come back later—unlocking your direct referral commission rate (${DEFAULT_EXPERT_REFERRAL_PERCENT}% by default vs. ${DEFAULT_PLATFORM_PERCENT}% platform discovery).`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyProfileRefLink}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#14243b] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#2855C5] transition shrink-0 shadow-xs"
          >
            {copiedRef ? <Check size={14} className="text-accent" /> : <Share2 size={14} />}
            <span>
              {copiedRef
                ? isAr
                  ? 'تم نسخ رابط الإحالة!'
                  : 'Referral Link Copied!'
                : isAr
                  ? 'نسخ رابط ملفي الشخصي'
                  : 'Copy My Referral Link'}
            </span>
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* Primary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: Total Gross Sales */}
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#637084]">
              {mode === 'admin'
                ? 'Total Gross Sales (GMV)'
                : isAr
                  ? 'إجمالي المبيعات المحققة'
                  : 'Total Gross Sales'}
            </p>
            <DollarSign size={15} className="text-[#637084]" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-[#14243b]">
            {loading ? '...' : formatEGP(summary.totalGrossSalesEGP, isAr)}
          </p>
          <p className="mt-1 text-[11px] text-[#637084]">
            {summary.paidBookingsCount}{' '}
            {isAr ? 'حجز مدفوع ومؤكد' : 'realized paid booking(s)'}
          </p>
        </div>

        {/* Card 2: Net Profit (Admin = Bok Bok Net Profit; Expert = Expert Net Profit) */}
        <div className="rounded-2xl bg-[#14243b] text-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-accent">
              {mode === 'admin'
                ? 'Bok Bok Net Profit'
                : isAr
                  ? 'صافي ربحك (بعد العمولة)'
                  : 'Your Net Profit'}
            </p>
            <TrendingUp size={15} className="text-accent" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-white">
            {loading
              ? '...'
              : formatEGP(
                  mode === 'admin' ? summary.bokBokNetProfitEGP : summary.expertNetProfitEGP,
                  isAr,
                )}
          </p>
          <p className="mt-1 text-[11px] text-white/75">
            {mode === 'admin'
              ? `Effective platform take rate: ${summary.effectiveTakeRatePercent}%`
              : isAr
                ? `صافي مستحقاتك بعد خصم عمولة المنصة (${formatEGP(summary.bokBokNetProfitEGP, isAr)})`
                : `Net earnings after ${formatEGP(summary.bokBokNetProfitEGP, false)} platform fee`}
          </p>
        </div>

        {/* Card 3: Counterpart Share / Referral Savings */}
        {mode === 'admin' ? (
          <div className="rounded-2xl bg-white border border-[#E2E8F0] p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#637084]">
                Expert Net Payouts
              </p>
              <Users size={15} className="text-[#637084]" />
            </div>
            <p className="mt-2 text-2xl sm:text-3xl font-bold text-[#14243b]">
              {loading ? '...' : formatEGP(summary.expertNetProfitEGP, false)}
            </p>
            <p className="mt-1 text-[11px] text-[#637084]">
              Net owed/earned by experts after fees
            </p>
          </div>
        ) : (
          <div className="rounded-2xl bg-white border border-[#E2E8F0] p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#637084]">
                {isAr ? 'وفورات رابط الإحالة الخاص بك' : 'Saved via Your Referral Link'}
              </p>
              <Share2 size={15} className="text-[#2855C5]" />
            </div>
            <p className="mt-2 text-2xl sm:text-3xl font-bold text-emerald-700">
              {loading ? '...' : formatEGP(summary.totalReferralSavedEGP, isAr)}
            </p>
            <p className="mt-1 text-[11px] text-[#637084]">
              {split.expert_referral.bookingsCount}{' '}
              {isAr ? 'حجز عبر رابطك المباشر' : 'direct referral booking(s)'}
            </p>
          </div>
        )}

        {/* Card 4: Pending Pipeline & Refunds */}
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#637084]">
              {isAr ? 'قيد التحقق / المسترد' : 'Pending & Refunded'}
            </p>
            <Briefcase size={15} className="text-[#637084]" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-bold text-[#14243b]">
            {loading ? '...' : formatEGP(summary.totalPendingPipelineEGP, isAr)}
          </p>
          <p className="mt-1 text-[11px] text-[#637084]">
            {summary.pendingBookingsCount} {isAr ? 'قيد الدفع/المراجعة' : 'pending'} ·{' '}
            {formatEGP(summary.totalRefundedEGP, isAr)} {isAr ? 'مسترد' : 'refunded'}
          </p>
        </div>
      </div>

      {/* Acquisition Source Split & Monthly Trend */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Source Split Card */}
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#14243b]">
              {isAr ? 'توزيع المبيعات حسب مصدر العميل' : 'Sales & Profit by Acquisition Source'}
            </h2>
            <p className="text-xs text-[#637084] mt-0.5">
              {isAr
                ? 'مقارنة الحجوزات القادمة من روابط الخبراء المباشرة مقابل منصة بوك بوك.'
                : 'Comparison between 30-day Expert Referral Links vs. Bok Bok Marketplace discovery.'}
            </p>
          </div>

          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-[#2855C5]">
                {isAr ? 'روابط الإحالة المباشرة' : 'Expert Referral Links'} ({referralSharePct}%)
              </span>
              <span className="text-[#14243b]">
                {isAr ? 'منصة بوك بوك' : 'Bok Bok Marketplace'} ({marketplaceSharePct}%)
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-[#F1F5F9] overflow-hidden flex">
              <div
                className="h-full bg-[#2855C5] transition-all"
                style={{ width: `${referralSharePct}%` }}
              />
              <div
                className="h-full bg-[#14243b] transition-all"
                style={{ width: `${marketplaceSharePct}%` }}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 pt-2">
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#2855C5]">
                  {isAr ? 'رابط الخبير المباشر' : 'Expert Referral Link'}
                </span>
                <span className="rounded-full bg-[#E8EFFF] px-2 py-0.5 text-[10px] font-bold text-[#2855C5]">
                  {split.expert_referral.bookingsCount} {isAr ? 'حجز' : 'bookings'}
                </span>
              </div>
              <p className="text-lg font-bold text-[#14243b]">
                {formatEGP(split.expert_referral.grossSalesEGP, isAr)}
              </p>
              <p className="text-[11px] text-[#637084]">
                {mode === 'admin'
                  ? `Bok Bok Net: ${formatEGP(split.expert_referral.bokBokNetProfitEGP)} · Expert Net: ${formatEGP(split.expert_referral.expertNetProfitEGP)}`
                  : isAr
                    ? `صافي ربحك: ${formatEGP(split.expert_referral.expertNetProfitEGP, true)}`
                    : `Your Net Profit: ${formatEGP(split.expert_referral.expertNetProfitEGP)}`}
              </p>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#14243b]">
                  {isAr ? 'منصة بوك بوك (Marketplace)' : 'Bok Bok Marketplace'}
                </span>
                <span className="rounded-full bg-[#E2E8F0] px-2 py-0.5 text-[10px] font-bold text-[#14243b]">
                  {split.platform.bookingsCount} {isAr ? 'حجز' : 'bookings'}
                </span>
              </div>
              <p className="text-lg font-bold text-[#14243b]">
                {formatEGP(split.platform.grossSalesEGP, isAr)}
              </p>
              <p className="text-[11px] text-[#637084]">
                {mode === 'admin'
                  ? `Bok Bok Net: ${formatEGP(split.platform.bokBokNetProfitEGP)} · Expert Net: ${formatEGP(split.platform.expertNetProfitEGP)}`
                  : isAr
                    ? `صافي ربحك: ${formatEGP(split.platform.expertNetProfitEGP, true)}`
                    : `Your Net Profit: ${formatEGP(split.platform.expertNetProfitEGP)}`}
              </p>
            </div>

            {split.external && (split.external.bookingsCount > 0 || mode === 'expert') && (
              <div className="sm:col-span-2 rounded-xl border border-accent/40 bg-secondary/40 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#14243b]">
                    {isAr
                      ? 'جلسات خارجية مسجلة (0% عمولة بوك بوك)'
                      : 'External Sessions Logged (0% Bok Bok Fee)'}
                  </span>
                  <span className="rounded-full bg-white border border-[#E2E8F0] px-2.5 py-0.5 text-[10px] font-bold text-[#14243b]">
                    {split.external.bookingsCount} {isAr ? 'جلسة' : 'sessions'}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-lg font-bold text-[#14243b]">
                    {formatEGP(split.external.grossSalesEGP, isAr)}
                  </p>
                  <p className="text-[11px] text-[#637084]">
                    {mode === 'admin'
                      ? `Bok Bok Net: ${formatEGP(0)} · Expert Net: ${formatEGP(split.external.expertNetProfitEGP)}`
                      : isAr
                        ? `صافي ربحك 100%: ${formatEGP(split.external.expertNetProfitEGP, true)}`
                        : `100% Your Net Profit: ${formatEGP(split.external.expertNetProfitEGP)}`}
                  </p>
                </div>
                {split.external.byChannel && Object.keys(split.external.byChannel).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {Object.values(split.external.byChannel).map((ch: any) => (
                      <span
                        key={ch.source}
                        className="inline-flex items-center gap-1 rounded-full bg-white border border-[#E2E8F0] px-2.5 py-0.5 text-[10px] font-semibold text-[#14243b]"
                      >
                        <span>{ch.label}:</span>
                        <strong>{ch.bookingsCount}</strong>
                        <span className="text-[#637084]">({formatEGP(ch.grossSalesEGP, isAr)})</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Monthly Revenue & Net Profit Trend */}
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#14243b]">
              {isAr ? 'الأداء الشهري للمبيعات وصافي الربح' : 'Monthly Sales & Net Profit Trend'}
            </h2>
            <p className="text-xs text-[#637084] mt-0.5">
              {mode === 'admin'
                ? 'Monthly Gross Sales vs. Bok Bok Net Profit.'
                : isAr
                  ? 'إجمالي المبيعات الشهرية وصافي أرباحك.'
                  : 'Monthly Gross Sales vs. Your Net Profit.'}
            </p>
          </div>

          {monthlyTrend.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E2E8F0] p-8 text-center text-xs text-[#637084]">
              {isAr ? 'لا توجد مبيعات محققة في هذه الفترة بعد.' : 'No realized paid bookings in this period yet.'}
            </div>
          ) : (
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {monthlyTrend.map((m) => {
                const netVal = mode === 'admin' ? m.bokBokNetProfitEGP : m.expertNetProfitEGP
                const grossPct = Math.max(4, Math.round((m.grossSalesEGP / maxMonthGross) * 100))
                return (
                  <div key={m.month} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#14243b]">
                        {m.month}{' '}
                        <span className="font-normal text-[#637084]">
                          ({m.bookingsCount} {isAr ? 'حجز' : 'bookings'})
                        </span>
                      </span>
                      <span className="text-[11px] font-semibold text-[#637084]">
                        {isAr ? 'إجمالي:' : 'Sales:'}{' '}
                        <strong className="text-[#14243b]">{formatEGP(m.grossSalesEGP, isAr)}</strong> ·{' '}
                        {isAr ? 'صافي:' : 'Net:'}{' '}
                        <strong className="text-emerald-700">{formatEGP(netVal, isAr)}</strong>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#14243b]"
                        style={{ width: `${grossPct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Per-Service Breakdown Table */}
      <div className="rounded-2xl bg-white border border-[#E2E8F0] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#14243b]">
              {isAr ? 'تفاصيل المبيعات وصافي الربح لكل خدمة' : 'Per-Service Sales & Net Profit'}
            </h2>
            <p className="text-xs text-[#637084] mt-0.5">
              {mode === 'admin'
                ? 'Active dual commission rates and realized revenue per service.'
                : isAr
                  ? 'نسب العمولة المطبقة والمبيعات وصافي الربح لكل عرض من عروضك.'
                  : 'Active commission rates, booking sources, gross sales, and your net profit per service.'}
            </p>
          </div>
          {mode === 'admin' && (
            <Link
              href="/admin/services"
              className="text-xs font-bold text-[#2855C5] hover:underline"
            >
              Manage Per-Service Commission % →
            </Link>
          )}
        </div>

      <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[11px] uppercase tracking-wider text-[#637084]">
                <th className="py-2.5 pe-4 text-start">{isAr ? 'الخدمة' : 'Service'}</th>
                {mode === 'admin' && <th className="py-2.5 px-3 text-start">{isAr ? 'الخبير' : 'Expert'}</th>}
                <th className="py-2.5 px-3 text-start">{isAr ? 'العمولة (رابط / منصة)' : 'Rates (Ref / Mkt)'}</th>
                <th className="py-2.5 px-3 text-start">{isAr ? 'الحجوزات (رابط / منصة)' : 'Bookings (Ref / Mkt)'}</th>
                <th className="py-2.5 px-3 text-start">{isAr ? 'إجمالي المبيعات' : 'Gross Sales'}</th>
                <th className="py-2.5 px-3 text-start">
                  {mode === 'admin' ? (isAr ? 'صافي ربح بوك بوك' : 'Bok Bok Net Profit') : isAr ? 'عمولة المنصة' : 'Platform Fee'}
                </th>
                <th className="py-2.5 ps-3 text-end">
                  {mode === 'admin' ? (isAr ? 'صافي مستحقات الخبير' : 'Expert Net Payout') : isAr ? 'صافي ربحك' : 'Your Net Profit'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {(data?.byService || []).length === 0 ? (
                <tr>
                  <td colSpan={mode === 'admin' ? 7 : 6} className="py-8 text-center text-[#637084]">
                    {isAr ? 'لا توجد خدمات مسجلة بعد.' : 'No services found.'}
                  </td>
                </tr>
              ) : (
                (data?.byService || []).map((s: any) => (
                  <tr key={s.serviceId} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 pe-4 font-bold text-[#14243b]">
                      {isAr ? s.titleAr || s.titleEn : s.titleEn}
                    </td>
                    {mode === 'admin' && (
                      <td className="py-3 px-3 text-[#637084] font-medium">{s.expertName}</td>
                    )}
                    <td className="py-3 px-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-bold text-[#14243b]">
                        {s.expertReferralPercent}% / {s.platformPercent}%
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[#637084]">
                      <strong className="text-[#14243b]">{s.paidBookingsCount}</strong>{' '}
                      <span className="text-[11px]">
                        ({s.referralBookingsCount} {isAr ? 'إحالة' : 'ref'} · {s.marketplaceBookingsCount} {isAr ? 'منصة' : 'mkt'})
                      </span>
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#14243b]">
                      {formatEGP(s.grossSalesEGP, isAr)}
                    </td>
                    <td
                      className={`py-3 px-3 font-bold ${
                        mode === 'admin' ? 'text-emerald-700' : 'text-[#637084]'
                      }`}
                    >
                      {formatEGP(s.bokBokNetProfitEGP, isAr)}
                    </td>
                    <td
                      className={`py-3 ps-3 text-end font-bold ${
                        mode === 'expert' ? 'text-emerald-700' : 'text-[#14243b]'
                      }`}
                    >
                      {formatEGP(s.expertNetProfitEGP, isAr)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Per-Expert Breakdown Table (Admin Only) */}
      {mode === 'admin' && Array.isArray(data?.byExpert) && (
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#14243b]">
              Per-Expert Sales, Take-Rate & Payouts
            </h2>
            <p className="text-xs text-[#637084] mt-0.5">
              Aggregated realized sales, Bok Bok net profit, and net expert payouts by specialist.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[11px] uppercase tracking-wider text-[#637084]">
                  <th className="py-2.5 pr-4">Expert</th>
                  <th className="py-2.5 px-3">Paid Bookings</th>
                  <th className="py-2.5 px-3">Source Split (Ref / Mkt)</th>
                  <th className="py-2.5 px-3">Gross Sales</th>
                  <th className="py-2.5 px-3">Bok Bok Net Profit</th>
                  <th className="py-2.5 pl-3 text-right">Expert Net Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {data.byExpert.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#637084]">
                      No paid bookings recorded in this period yet.
                    </td>
                  </tr>
                ) : (
                  data.byExpert.map((ex: any) => (
                    <tr key={ex.expertId} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 pr-4 font-bold text-[#14243b]">{ex.expertName}</td>
                      <td className="py-3 px-3 font-semibold text-[#14243b]">
                        {ex.paidBookingsCount}
                      </td>
                      <td className="py-3 px-3 text-[#637084]">
                        {ex.referralBookingsCount} direct · {ex.marketplaceBookingsCount} marketplace
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#14243b]">
                        {formatEGP(ex.grossSalesEGP)}
                      </td>
                      <td className="py-3 px-3 font-bold text-emerald-700">
                        {formatEGP(ex.bokBokNetProfitEGP)}
                      </td>
                      <td className="py-3 pl-3 text-right font-bold text-[#14243b]">
                        {formatEGP(ex.expertNetProfitEGP)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
