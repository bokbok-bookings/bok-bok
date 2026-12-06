'use client'

import React, { useState } from 'react'
import { Share2, Check } from 'lucide-react'
import {
  buildExpertReferralUrl,
  DEFAULT_EXPERT_REFERRAL_PERCENT,
  DEFAULT_PLATFORM_PERCENT,
} from '@/lib/services/commission'
import { useLanguage } from '@/lib/i18n/language-context'

export function ReferralLinkBanner({
  expertSlugOrId,
}: {
  expertSlugOrId: string
}) {
  const { isAr, locale } = useLanguage()
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    if (typeof window === 'undefined' || !expertSlugOrId) return
    const url = buildExpertReferralUrl({
      origin: window.location.origin,
      path: `${isAr ? '/ar' : ''}/experts/${expertSlugOrId}`,
      expertSlugOrId,
    })
    navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  return (
    <div className="rounded-3xl border border-[#2855C5]/25 bg-[#E8EFFF]/60 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-[#14243b]">
            {locale('Your Personal Referral Link', 'رابط الإحالة الشخصي الخاص بك')}
          </span>
          <span className="rounded-full bg-[#14243b] px-2.5 py-0.5 text-[10px] font-bold text-accent">
            {locale(
              `30-Day Window · ${DEFAULT_EXPERT_REFERRAL_PERCENT}% Default Fee (vs. ${DEFAULT_PLATFORM_PERCENT}% Platform)`,
              `نافذة 30 يوماً · عمولة ${DEFAULT_EXPERT_REFERRAL_PERCENT}% افتراضية (بدلاً من ${DEFAULT_PLATFORM_PERCENT}% للمنصة)`
            )}
          </span>
        </div>
        <p className="text-[11px] text-[#637084] leading-relaxed max-w-2xl">
          {isAr ? (
            <>
              شارك رابط صفحتك أو خدماتك مع جمهورك. أي عميل يضغط على رابطك{' '}
              <code dir="ltr" className="rounded bg-white/80 px-1 py-0.5 text-[10px] font-bold text-[#14243b]">
                ?ref={expertSlugOrId}
              </code>{' '}
              يُحسب لك مباشرة لمدة 30 يوماً — وتُطبّق عليه عمولة الإحالة المباشرة بدلاً من عمولة المنصة.
            </>
          ) : (
            <>
              Share your profile or service links with your own audience. Any client who clicks your{' '}
              <code className="rounded bg-white/80 px-1 py-0.5 text-[10px] font-bold text-[#14243b]">
                ?ref={expertSlugOrId}
              </code>{' '}
              link is attributed directly to you for 30 days—applying your direct referral commission rate instead of the marketplace fee.
            </>
          )}
        </p>
      </div>
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center justify-center gap-2 rounded-full bg-[#14243b] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#2855C5] transition shrink-0 shadow-xs"
      >
        {copied ? <Check size={14} className="text-accent" /> : <Share2 size={14} />}
        <span>
          {copied
            ? locale('Referral Link Copied!', 'تم نسخ رابط الإحالة!')
            : locale('Copy Profile Referral Link', 'نسخ رابط إحالة الصفحة')}
        </span>
      </button>
    </div>
  )
}
