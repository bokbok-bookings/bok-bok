'use client'

import React, { useState } from 'react'
import { WifiOff, RefreshCw, Home } from 'lucide-react'
import { BokBok } from '@/components/brand/bok-bok'
import { useLanguage } from '@/lib/i18n/language-context'

export default function OfflinePage() {
  const { isAr, dir, locale } = useLanguage()
  const [retrying, setRetrying] = useState(false)

  const handleRetry = () => {
    setRetrying(true)
    if (typeof window !== 'undefined') {
      window.location.reload()
    }
  }

  const handleGoHome = () => {
    if (typeof window !== 'undefined') {
      window.location.href = isAr ? '/ar' : '/'
    }
  }

  return (
    <main
      dir={dir}
      className="min-h-[75vh] bg-[#F8FAFC] flex items-center justify-center px-5 py-16"
    >
      <div className="w-full max-w-md rounded-3xl bg-white border border-[#E2E8F0] shadow-sm p-8 text-center">
        <div className="mx-auto mb-5 flex size-16 items-center justify-center rounded-2xl bg-[#142D4E] text-[#FCAD35] shadow-md">
          <WifiOff className="size-8" />
        </div>

        <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#FCAD35]">
          <BokBok text="Bok Bok" />
        </div>

        <h1 className="text-2xl font-bold text-[#142D4E] mb-3">
          {locale('You are currently offline', 'أنت غير متصل بالإنترنت حالياً')}
        </h1>

        <p className="text-sm text-[#64748B] leading-relaxed mb-6">
          {locale(
            'It looks like your internet connection was interrupted. Viewing live bookings, rescheduling, and payments require an active connection.',
            'يبدو أن اتصالك بالإنترنت قد انقطع. يتطلب عرض الحجوزات أو إعادة الجدولة أو إتمام المدفوعات اتصالاً نشطاً بالإنترنت.'
          )}
        </p>

        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            type="button"
            onClick={handleRetry}
            disabled={retrying}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#142D4E] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#142D4E]/90 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`size-4 ${retrying ? 'animate-spin' : ''}`} />
            {retrying
              ? locale('Checking connection...', 'جاري التحقق من الاتصال...')
              : locale('Retry Connection', 'إعادة المحاولة')}
          </button>

          <button
            type="button"
            onClick={handleGoHome}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3 text-sm font-semibold text-[#142D4E] transition hover:bg-[#F1F5F9] cursor-pointer"
          >
            <Home className="size-4" />
            {locale('Back to Home', 'العودة للرئيسية')}
          </button>
        </div>
      </div>
    </main>
  )
}
