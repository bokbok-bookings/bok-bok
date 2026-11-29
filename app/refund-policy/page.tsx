'use client'

import React from 'react'
import Link from 'next/link'
import { RotateCcw, ShieldCheck, ArrowLeft, Mail } from 'lucide-react'
import { useLanguage } from '@/lib/i18n/language-context'

export default function RefundPolicyPage() {
  const { isAr, localeHref } = useLanguage()

  const lastUpdated = isAr ? 'آخر تحديث: نوفمبر 2026' : 'Last updated: November 2026'

  const tiers = [
    {
      name: isAr ? 'السياسة المرنة (صديقة للعميل)' : 'Customer Friendly (Flexible)',
      full: isAr ? 'قبل 24 ساعة فأكثر من الجلسة' : '24+ hours before session',
      half: isAr ? 'بين 6 و24 ساعة قبل الجلسة' : '6 to 24 hours before session',
      none: isAr ? 'أقل من 6 ساعات قبل الجلسة' : 'Less than 6 hours before session',
    },
    {
      name: isAr ? 'السياسة القياسية (الافتراضية)' : 'Standard (Default)',
      full: isAr ? 'قبل 48 ساعة فأكثر من الجلسة' : '48+ hours before session',
      half: isAr ? 'بين 24 و48 ساعة قبل الجلسة' : '24 to 48 hours before session',
      none: isAr ? 'أقل من 24 ساعة قبل الجلسة' : 'Less than 24 hours before session',
    },
    {
      name: isAr ? 'سياسة حماية الخبير' : 'Expert Protection',
      full: isAr ? 'قبل 72 ساعة فأكثر من الجلسة' : '72+ hours before session',
      half: isAr ? 'بين 24 و72 ساعة قبل الجلسة' : '24 to 72 hours before session',
      none: isAr ? 'أقل من 24 ساعة قبل الجلسة' : 'Less than 24 hours before session',
    },
  ]

  const rules = isAr
    ? [
        'يتم تحديد سياسة الإلغاء لكل خدمة بوضوح في صفحة الخدمة قبل إتمام الدفع، ويحتفظ حجزك بنفس السياسة التي كانت سارية وقت الدفع.',
        'يتم تقديم طلبات الإلغاء وإعادة الجدولة مباشرة من خلال رابط إدارة الحجز المرسل إلى بريدك الإلكتروني.',
        'يُسمح للعميل بإعادة جدولة جلسات الاستشارات الفردية مجاناً حتى مرتين (2) قبل الموعد النهائي المسموح به لإعادة الجدولة.',
        'لا توجد رسوم شحن أو توصيل حيث تُقدم الخدمات رقمياً عبر Google Meet أو حضورياً في مقر الجلسة.',
        'لا يوجد استرداد في حال عدم الحضور (No-Show) أو الإلغاء بعد انتهاء المهلة المحددة أو بعد بدء الجلسة.',
        'تُرد المبالغ المستحقة عبر نفس وسيلة الدفع الأصلية (البطاقة البنكية / المحفظة عبر كاشير، أو تحويل إنستاباي) خلال 7 إلى 14 يوم عمل من تاريخ الموافقة. ويختلف توقيت ظهور المبلغ في رصيد بطاقتك حسب سياسة البنك المُصدر.',
      ]
    : [
        'Each service displays its exact cancellation policy clearly before checkout, and your booking permanently locks in the policy active at the time of payment.',
        'All cancellation and rescheduling requests must be submitted directly through our website via the booking management link emailed to you.',
        'Clients may reschedule 1-on-1 consultations up to two (2) times free of charge before the session’s rescheduling deadline.',
        'No physical shipping or delivery fees apply, as services are delivered digitally via Google Meet or in-person at the scheduled venue.',
        'No refunds are issued for no-shows, cancellations outside the eligible notice window, or after a session has started or concluded.',
        'Approved refunds are returned via the original payment method (Card/Wallet via Kashier, or InstaPay) within 7 to 14 business days of approval. Actual posting time on your card statement varies according to your issuing bank’s policy.',
      ]

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-4xl px-5 sm:px-8 py-12 sm:py-16 space-y-8">
        {/* Header */}
        <div className="space-y-4">
          <Link
            href={localeHref('/')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
          >
            <ArrowLeft size={14} className={isAr ? 'rotate-180' : ''} />
            <span>{isAr ? 'العودة للرئيسية' : 'Back to Home'}</span>
          </Link>

          <div className="rounded-3xl border border-border bg-surface p-6 sm:p-8 shadow-xs space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-secondary border border-accent/30 px-3 py-1 text-[11px] font-bold text-primary">
              <RotateCcw size={14} />
              <span>{isAr ? 'الإلغاء والاسترداد وإعادة الجدولة' : 'Cancellations, Refunds & Rescheduling'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-primary">
              {isAr ? 'سياسة الإلغاء والاسترداد' : 'Refund & Cancellation Policy'}
            </h1>
            <p className="text-xs text-muted-foreground">{lastUpdated}</p>
          </div>
        </div>

        {/* Policy Tiers */}
        <div className="grid gap-4 sm:grid-cols-3">
          {tiers.map((tier) => (
            <div
              key={tier.name}
              className="rounded-3xl border border-border bg-surface p-5 shadow-xs space-y-3"
            >
              <h2 className="text-sm font-bold text-primary">{tier.name}</h2>
              <div className="space-y-2 text-xs">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200/70 p-2.5">
                  <span className="font-bold text-emerald-800 block">
                    {isAr ? 'استرداد 100%' : '100% Refund'}
                  </span>
                  <span className="text-emerald-900/80 text-[11px]">{tier.full}</span>
                </div>
                <div className="rounded-xl bg-amber-50 border border-amber-200/70 p-2.5">
                  <span className="font-bold text-amber-800 block">
                    {isAr ? 'استرداد 50%' : '50% Refund'}
                  </span>
                  <span className="text-amber-900/80 text-[11px]">{tier.half}</span>
                </div>
                <div className="rounded-xl bg-rose-50 border border-rose-200/70 p-2.5">
                  <span className="font-bold text-rose-800 block">
                    {isAr ? 'لا يوجد استرداد (0%)' : 'No Refund (0%)'}
                  </span>
                  <span className="text-rose-900/80 text-[11px]">{tier.none}</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Detailed Rules */}
        <div className="rounded-3xl border border-border bg-surface p-6 sm:p-10 shadow-xs space-y-4">
          <h2 className="text-base sm:text-lg font-bold text-primary">
            {isAr ? 'تفاصيل وشروط الاسترداد' : 'Refund Terms & Processing'}
          </h2>
          <ul className="space-y-3 text-xs sm:text-sm text-foreground/85 leading-relaxed list-disc ps-5">
            {rules.map((rule, idx) => (
              <li key={idx}>{rule}</li>
            ))}
          </ul>
        </div>

        {/* Related Policies Footer Card */}
        <div className="rounded-3xl border border-border bg-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-2xl bg-secondary flex items-center justify-center text-primary shrink-0">
              <ShieldCheck size={20} />
            </div>
            <div>
              <p className="text-xs font-bold text-primary">
                {isAr ? 'تحتاج مساعدة في طلب استرداد؟' : 'Need help with a refund request?'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {isAr
                  ? 'تواصل مع فريق الدعم وسنكون سعداء بمساعدتك.'
                  : 'Contact our support team and we will be happy to assist you.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={localeHref('/terms')}
              className="rounded-full border border-border bg-background px-4 py-2 text-xs font-bold text-primary hover:border-accent transition"
            >
              {isAr ? 'الشروط والأحكام' : 'Terms & Conditions'}
            </Link>
            <Link
              href={localeHref('/privacy')}
              className="rounded-full border border-border bg-background px-4 py-2 text-xs font-bold text-primary hover:border-accent transition"
            >
              {isAr ? 'سياسة الخصوصية' : 'Privacy Policy'}
            </Link>
            <Link
              href={localeHref('/contact')}
              className="inline-flex items-center gap-1.5 rounded-full bg-accent hover:bg-accent-hover px-4 py-2 text-xs font-bold text-primary transition"
            >
              <Mail size={13} />
              <span>{isAr ? 'تواصل معنا' : 'Contact Us'}</span>
            </Link>
          </div>
        </div>
      </div>
    </main>
  )
}
