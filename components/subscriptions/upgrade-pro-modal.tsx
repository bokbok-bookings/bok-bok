'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Crown, Globe2, Check, X, Loader2, ShieldCheck, ArrowRight } from 'lucide-react'
import { useLanguage } from '@/lib/i18n/language-context'
import { PRO_PRICE_EGP } from '@/lib/subscriptions/entitlements'

interface UpgradeProModalProps {
  open: boolean
  onClose: () => void
  featureContext?: string
}

export function UpgradeProModal({ open, onClose, featureContext }: UpgradeProModalProps) {
  const { isAr, dir } = useLanguage()
  const router = useRouter()
  const [startingCheckout, setStartingCheckout] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open) return null

  const handleUpgradeNow = async () => {
    setStartingCheckout(true)
    setError(null)
    try {
      const res = await fetch('/api/dashboard/subscription/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ display: isAr ? 'ar' : 'en' }),
      })
      const data = await res.json()
      if (!res.ok || !data.success || !data.sessionUrl) {
        throw new Error(data.error || (isAr ? 'تعذر بدء عملية الاشتراك' : 'Could not start checkout'))
      }
      window.location.href = data.sessionUrl
    } catch (err: any) {
      setError(err?.message || (isAr ? 'حدث خطأ غير متوقع' : 'Something went wrong'))
      setStartingCheckout(false)
    }
  }

  const benefits = isAr
    ? [
        'الوصول الكامل لأسواق الخليج (السعودية، الإمارات، الكويت، قطر، البحرين، عُمان)',
        'الوصول للسوق العالمي واستقبال الحجوزات من أي دولة',
        'تسعير الخدمات بعملات متعددة (ريال، درهم، دينار، دولار...)',
        'ظهور ملفك وخدماتك للعملاء الدوليين',
        'نفس نسب العمولة (10% إحالة الخبير / 20% إحالة BokBok)',
        'إلغاء في أي وقت مع استمرار المميزات حتى نهاية الشهر',
      ]
    : [
        'Full GCC market access (Saudi Arabia, UAE, Kuwait, Qatar, Bahrain, Oman)',
        'Global market access — accept bookings worldwide',
        'Multi-currency service pricing (SAR, AED, KWD, QAR, BHD, OMR, USD)',
        'International customer visibility across catalog & search',
        'Same commission rates (10% expert-referred / 20% BokBok-referred)',
        'Cancel anytime — keep Pro access until your 30-day period ends',
      ]

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={onClose}
      dir={dir}
    >
      <div
        className="relative w-full max-w-lg rounded-2xl bg-surface shadow-2xl border border-border overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header gradient */}
        <div className="bg-gradient-to-br from-[#142D4E] via-[#1B3B66] to-[#102440] px-6 py-6 text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="absolute top-4 end-4 rounded-full p-1.5 text-white/70 hover:bg-white/15 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="inline-flex items-center gap-1.5 rounded-full bg-accent/20 border border-accent/40 px-3 py-1 text-xs font-semibold text-accent mb-3">
            <Crown className="h-3.5 w-3.5" />
            {isAr ? 'ميزة باقة Pro' : 'Pro Plan Feature'}
          </div>

          <h2 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
            <Globe2 className="h-6 w-6 text-accent shrink-0" />
            {isAr ? 'افتح الأسواق الخليجية والعالمية' : 'Unlock GCC & Global Markets'}
          </h2>

          {featureContext && (
            <p className="mt-1.5 text-sm text-white/80">{featureContext}</p>
          )}
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Price callout */}
          <div className="flex items-baseline justify-between rounded-xl bg-secondary border border-accent/40 px-4 py-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                {isAr ? 'باقة BokBok Pro' : 'BokBok Pro Plan'}
              </span>
              <p className="text-xs text-muted-foreground mt-0.5">
                {isAr ? 'اشتراك شهري (كل 30 يوم) — بدون ضريبة إضافية' : 'Monthly (every 30 days) — no extra VAT'}
              </p>
            </div>
            <div className="text-end">
              <span className="text-2xl font-extrabold text-primary">
                {isAr ? `${PRO_PRICE_EGP} ج.م` : `EGP ${PRO_PRICE_EGP}`}
              </span>
              <span className="text-xs text-muted-foreground block">
                {isAr ? '/ شهرياً' : '/ month'}
              </span>
            </div>
          </div>

          {/* Benefits */}
          <ul className="space-y-2.5">
            {benefits.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm text-primary/90">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <Check className="h-3.5 w-3.5" />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          {/* Consent note */}
          <p className="flex items-start gap-2 text-[11px] text-muted-foreground leading-relaxed">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
            {isAr
              ? `بالضغط على "الترقية الآن"، سيتم تحويلك لصفحة الدفع الآمنة عبر Kashier لحفظ بطاقتك وتفعيل التجديد التلقائي بمبلغ ${PRO_PRICE_EGP} ج.م كل 30 يوماً حتى الإلغاء.`
              : `By clicking "Upgrade Now", you will be redirected to Kashier's secure checkout to save your card and authorise EGP ${PRO_PRICE_EGP} every 30 days until you cancel.`}
          </p>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleUpgradeNow}
              disabled={startingCheckout}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-accent hover:bg-accent-hover px-5 py-3 text-sm font-bold text-primary disabled:opacity-60 transition shadow-sm"
            >
              {startingCheckout ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              {startingCheckout
                ? isAr
                  ? 'جاري التحويل للدفع...'
                  : 'Redirecting to checkout...'
                : isAr
                  ? `الترقية إلى Pro (${PRO_PRICE_EGP} ج.م/شهر)`
                  : `Upgrade to Pro (EGP ${PRO_PRICE_EGP}/mo)`}
              {!startingCheckout && <ArrowRight className={`h-4 w-4 ${isAr ? 'rotate-180' : ''}`} />}
            </button>

            <button
              type="button"
              onClick={() => {
                onClose()
                router.push('/dashboard/billing')
              }}
              className="inline-flex items-center justify-center rounded-xl border border-border px-4 py-3 text-sm font-medium text-primary hover:bg-secondary transition"
            >
              {isAr ? 'إدارة الاشتراك' : 'Manage Billing'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
