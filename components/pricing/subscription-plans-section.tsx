'use client'

import React from 'react'
import Link from 'next/link'
import { Check, Crown, Globe2, ShieldCheck, ArrowRight } from 'lucide-react'
import { useLanguage } from '@/lib/i18n/language-context'
import { PRO_PRICE_EGP } from '@/lib/subscriptions/entitlements'

interface SubscriptionPlansSectionProps {
  compact?: boolean
  showFaq?: boolean
}

export function SubscriptionPlansSection({
  compact = false,
  showFaq = false,
}: SubscriptionPlansSectionProps) {
  const { isAr, localeHref } = useLanguage()

  const hobbyFeatures = isAr
    ? [
        'السوق المصري فقط (مصر)',
        'تسعير الخدمات بالجنيه المصري (EGP)',
        'إدارة الحجوزات الأساسية كاملة',
        'عمولة 10% للحجوزات بإحالة الخبير',
        'عمولة 20% للحجوزات بإحالة BokBok',
      ]
    : [
        'Egypt market only',
        'EGP service pricing',
        'Full basic booking management',
        '10% expert-referred commission',
        '20% BokBok-referred commission',
      ]

  const proFeatures = isAr
    ? [
        'كل مميزات باقة Hobby',
        'الوصول الكامل لأسواق الخليج العربي (GCC)',
        'الوصول للسوق العالمي (Global)',
        'تسعير الخدمات بعملات متعددة (SAR, AED, USD...)',
        'ظهور ملفك وخدماتك للعملاء الدوليين',
        'نفس نسب العمولة (10% / 20%) بدون أي زيادة',
      ]
    : [
        'Everything in Hobby',
        'GCC market access (SA, AE, KW, QA, BH, OM)',
        'Global market access',
        'Multi-currency service pricing',
        'International customer visibility',
        'Same commission rates as Hobby (10% / 20%)',
      ]

  const faqs = isAr
    ? [
        {
          q: 'هل يمكنني إلغاء اشتراك Pro في أي وقت؟',
          a: 'نعم، الاشتراك شهري (كل 30 يوماً) ويمكن إلغاؤه في أي وقت من لوحة التحكم. ستستمر كافة مميزات Pro حتى نهاية الفترة المدفوعة.',
        },
        {
          q: 'ماذا يحدث لخدماتي الدولية عند الرجوع لباقة Hobby؟',
          a: 'لا يتم حذف أي خدمات أو أسعار دولية أو سجل حجوزات. فقط يتوقف ظهورك للعملاء خارج مصر، وتعود فوراً بمجرد إعادة الاشتراك في Pro.',
        },
        {
          q: 'هل السعر يشمل أي ضرائب إضافية؟',
          a: `لا توجد أي ضرائب أو رسوم إضافية — السعر النهائي هو ${PRO_PRICE_EGP} ج.م شهرياً فقط.`,
        },
        {
          q: 'هل الخبراء خارج مصر يحتاجون باقة Pro؟',
          a: 'باقة Hobby مخصصة حالياً للخبراء في السوق المصري فقط. الخبراء خارج مصر يحتاجون الاشتراك في باقة Pro لاستقبال الحجوزات من أسواقهم والعالم.',
        },
      ]
    : [
        {
          q: 'Can I cancel my Pro subscription anytime?',
          a: 'Yes. Pro is billed every 30 days and can be canceled anytime from your dashboard. You keep full Pro access until your current paid period ends.',
        },
        {
          q: 'What happens to my international services if I downgrade to Hobby?',
          a: 'Nothing is deleted — your services, multi-currency prices, and booking history stay safely stored. International visibility simply pauses and restores immediately if you upgrade again.',
        },
        {
          q: 'Is there any extra VAT on top of EGP 399?',
          a: `No additional VAT or hidden fees. The total price is flat EGP ${PRO_PRICE_EGP} per 30 days.`,
        },
        {
          q: 'Do experts based outside Egypt need Pro?',
          a: 'Hobby is Egypt-market only. Experts outside Egypt need the Pro plan to accept bookings across GCC and Global markets.',
        },
      ]

  return (
    <section
      id="pricing"
      className={compact ? 'py-16' : 'py-14 sm:py-20'}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="mx-auto max-w-5xl">
        {/* Heading */}
        <div className="text-center max-w-2xl mx-auto">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary border border-accent/40 px-3.5 py-1 text-xs font-bold text-primary">
            {isAr ? 'باقات خبراء BokBok' : 'BokBok Expert Plans'}
          </span>
          <h2 className="mt-4 text-3xl sm:text-4xl font-extrabold tracking-tight text-primary">
            {isAr ? 'ابدأ مجاناً، وانطلق للعالمية مع Pro' : 'Start free in Egypt, scale globally with Pro'}
          </h2>
          <p className="mt-3 text-sm sm:text-base text-muted-foreground">
            {isAr
              ? 'باقة واضحة بدون تعقيد. نفس نسب العمولة في جميع الباقات، وإلغاء في أي وقت.'
              : 'Simple, transparent pricing for experts. Commission rates stay identical across plans, and you can cancel anytime.'}
          </p>
        </div>

        {/* Cards */}
        <div className="mt-10 grid gap-6 md:grid-cols-2 items-stretch">
          {/* Hobby Card */}
          <div className="flex flex-col justify-between rounded-[28px] border border-border bg-surface p-7 sm:p-8 shadow-xs">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xl font-extrabold text-primary">Hobby</h3>
                  <p className="text-xs font-semibold text-muted-foreground mt-0.5">
                    {isAr ? 'مجاني للأبد' : 'Free forever'}
                  </p>
                </div>
                <span className="rounded-full bg-secondary px-3 py-1 text-[11px] font-bold text-primary">
                  🇪🇬 {isAr ? 'مصر فقط' : 'Egypt only'}
                </span>
              </div>

              <div className="mt-6 flex items-baseline gap-1.5">
                <span className="text-4xl font-extrabold tracking-tight text-primary">
                  {isAr ? '0 ج.م' : 'EGP 0'}
                </span>
                <span className="text-xs font-medium text-muted-foreground">
                  {isAr ? '/ للأبد' : '/ forever'}
                </span>
              </div>

              <ul className="mt-6 space-y-3 border-t border-border/70 pt-6">
                {hobbyFeatures.map((feat, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm text-primary/90">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8">
              <Link
                href={localeHref('/signup')}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-border bg-surface px-5 py-3 text-sm font-bold text-primary hover:border-primary hover:bg-secondary/60 transition"
              >
                {isAr ? 'ابدأ مجاناً الآن' : 'Get Started Free'}
                <ArrowRight className={`h-4 w-4 ${isAr ? 'rotate-180' : ''}`} />
              </Link>
            </div>
          </div>

          {/* Pro Card */}
          <div className="relative flex flex-col justify-between rounded-[28px] bg-gradient-to-br from-[#142D4E] via-[#1B3B66] to-[#102440] p-7 sm:p-8 text-primary-foreground shadow-xl ring-1 ring-accent/40 overflow-hidden">
            <div className="pointer-events-none absolute -top-20 -end-20 h-56 w-56 rounded-full bg-accent/15 blur-3xl" />

            <div className="relative">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xl font-extrabold text-white flex items-center gap-2">
                    <Crown className="h-5 w-5 text-accent" />
                    Pro
                  </h3>
                  <p className="text-xs font-semibold text-white/75 mt-0.5">
                    {isAr ? 'جميع الأسواق (مصر + الخليج + العالم)' : 'All markets (Egypt + GCC + Global)'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-accent/20 border border-accent/40 px-3 py-1 text-[11px] font-bold text-accent">
                  <Globe2 className="h-3.5 w-3.5" />
                  {isAr ? 'الأكثر نمواً' : 'Recommended'}
                </span>
              </div>

              <div className="mt-6 flex items-baseline gap-1.5">
                <span className="text-4xl font-extrabold tracking-tight text-white">
                  {isAr ? `${PRO_PRICE_EGP} ج.م` : `EGP ${PRO_PRICE_EGP}`}
                </span>
                <span className="text-xs font-medium text-white/75">
                  {isAr ? '/ شهرياً (كل 30 يوم)' : '/ month (30 days)'}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-accent/90">
                {isAr
                  ? 'السعر النهائي بدون ضريبة إضافية • إلغاء في أي وقت'
                  : 'Flat price, no extra VAT • Cancel anytime'}
              </p>

              <ul className="mt-6 space-y-3 border-t border-white/15 pt-6">
                {proFeatures.map((feat, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm text-white/95">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/20 text-accent">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative mt-8 space-y-2.5">
              <Link
                href={localeHref('/dashboard/billing')}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-accent hover:bg-accent-hover px-5 py-3 text-sm font-extrabold text-primary transition shadow-md"
              >
                {isAr ? `اشترك في Pro — ${PRO_PRICE_EGP} ج.م/شهر` : `Upgrade to Pro — EGP ${PRO_PRICE_EGP}/mo`}
                <ArrowRight className={`h-4 w-4 ${isAr ? 'rotate-180' : ''}`} />
              </Link>
              <p className="text-center text-[11px] text-white/70 flex items-center justify-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-accent" />
                {isAr
                  ? 'دفع آمن عبر Kashier • استمرار الصلاحية حتى نهاية الشهر عند الإلغاء'
                  : 'Secure Kashier billing • Keep access until period ends if canceled'}
              </p>
            </div>
          </div>
        </div>

        {/* Optional FAQ for /pricing page */}
        {showFaq && (
          <div className="mt-16">
            <h3 className="text-xl font-extrabold text-primary text-center">
              {isAr ? 'الأسئلة الشائعة حول الاشتراكات' : 'Subscription FAQ'}
            </h3>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {faqs.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-border bg-white p-5 shadow-2xs space-y-2"
                >
                  <p className="text-sm font-bold text-primary">{item.q}</p>
                  <p className="text-xs text-muted-foreground leading-relaxed">{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
