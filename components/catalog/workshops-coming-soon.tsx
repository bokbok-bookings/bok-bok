'use client'

import React from 'react'
import Link from 'next/link'
import { Clock, ArrowRight, Video, Users } from 'lucide-react'
import { useLanguage } from '@/lib/i18n/language-context'

export function WorkshopsComingSoon() {
  const { isAr, localeHref } = useLanguage()

  return (
    <main className="min-h-[75vh] bg-background text-foreground flex items-center justify-center px-5 py-8 sm:px-8">
      <div className="mx-auto max-w-2xl w-full rounded-3xl border border-border bg-surface p-8 sm:p-12 text-center shadow-xs space-y-6">
        <div className="inline-flex items-center gap-2 rounded-full bg-secondary border border-accent/40 px-4 py-1.5 text-xs font-bold text-primary">
          <Clock size={14} className="text-primary" />
          <span>{isAr ? 'قريباً على بوك بوك' : 'Coming Soon on Bok Bok'}</span>
        </div>

        <div className="space-y-3">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary">
            {isAr ? 'ورش العمل التفاعلية قادمة قريباً' : 'Hands-on Workshops Are Coming Soon'}
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-xl mx-auto">
            {isAr
              ? 'نركز حالياً على تقديم أفضل تجربة في الاستشارات الفردية والندوات المباشرة مع نخبة الخبراء. ستنطلق ورش العمل التطبيقية قريباً جداً.'
              : 'We are currently focused on delivering the best experience in 1-on-1 Consultations and Live Webinars with vetted experts. Interactive hands-on workshops will launch soon.'}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 pt-2 text-start">
          <Link
            href={localeHref('/consultations')}
            className="group rounded-2xl border border-border bg-background p-5 hover:border-accent transition-all flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex size-10 items-center justify-center rounded-xl bg-secondary text-primary border border-border">
                <Users size={18} />
              </div>
              <ArrowRight
                size={16}
                className={`text-muted-foreground group-hover:text-primary transition ${isAr ? 'rotate-180' : ''}`}
              />
            </div>
            <div>
              <h2 className="text-sm font-bold text-primary">
                {isAr ? 'الاستشارات الفردية (1-on-1)' : '1-on-1 Consultations'}
              </h2>
              <p className="text-xs text-muted-foreground mt-1">
                {isAr
                  ? 'احجز جلسة مباشرة ومخصصة مع خبير في مجالك.'
                  : 'Book a dedicated private session with a vetted expert.'}
              </p>
            </div>
          </Link>

          <Link
            href={localeHref('/webinars')}
            className="group rounded-2xl border border-border bg-background p-5 hover:border-accent transition-all flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex size-10 items-center justify-center rounded-xl bg-secondary text-primary border border-border">
                <Video size={18} />
              </div>
              <ArrowRight
                size={16}
                className={`text-muted-foreground group-hover:text-primary transition ${isAr ? 'rotate-180' : ''}`}
              />
            </div>
            <div>
              <h2 className="text-sm font-bold text-primary">
                {isAr ? 'الندوات المباشرة' : 'Live Webinars'}
              </h2>
              <p className="text-xs text-muted-foreground mt-1">
                {isAr
                  ? 'انضم لمحاضرات وجلسات نقاش حية مع نخبة المتخصصين.'
                  : 'Join live interactive talks and Q&A sessions with practitioners.'}
              </p>
            </div>
          </Link>
        </div>

        <div className="pt-2">
          <Link
            href={localeHref('/contact')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
          >
            {isAr
              ? 'هل لديك اقتراح لورشة عمل؟ تواصل معنا'
              : 'Have a workshop topic you want to see? Contact us'}
          </Link>
        </div>
      </div>
    </main>
  )
}
