'use client'

import React from 'react'
import Link from 'next/link'
import { FileText, ShieldCheck, ArrowLeft, Mail } from 'lucide-react'
import { useLanguage } from '@/lib/i18n/language-context'

export default function TermsPage() {
  const { isAr, localeHref } = useLanguage()

  const lastUpdated = isAr ? 'آخر تحديث: نوفمبر 2026' : 'Last updated: November 2026'

  const sections = isAr
    ? [
        {
          title: '١. نظرة عامة وقبول الشروط',
          items: [
            'مرحباً بك في منصة بوك بوك (Bok Bok). توفر المنصة خدمة حجز الاستشارات الفردية (1-on-1) وورش العمل والندوات مع خبراء معتمدين عبر الإنترنت أو حضورياً.',
            'باستخدامك للموقع أو إتمام أي حجز أو عملية دفع، فإنك توافق على الالتزام بهذه الشروط والأحكام وبسياسة الخصوصية وسياسة الإلغاء والاسترداد.',
            'خدمات المنصة مخصصة للبالغين (18 عاماً فأكثر) أو بموافقة ولي الأمر القانوني.',
          ],
        },
        {
          title: '٢. الحجز وتقديم الخدمة',
          items: [
            'فور إتمام عملية الدفع بنجاح عبر كاشير (أو التحقق من تحويل إنستاباي داخل مصر)، يتم تأكيد الحجز تلقائياً وإرسال بريد إلكتروني يحتوي على جميع تفاصيل الموعد ورابط صفحة إدارة الحجز.',
            'للجلسات الأونلاين: يتم تقديم الجلسة رقمياً عبر رابط Google Meet الذي يفتح قبل موعد الجلسة بـ 15 دقيقة. لا توجد أي رسوم شحن أو توصيل.',
            'للجلسات الحضورية: تُعقد الجلسة في العنوان المؤكد الموضح بصفحة الخدمة وفي رسالة التأكيد.',
          ],
        },
        {
          title: '٣. الأسعار والعملات والدفع الإلكتروني',
          items: [
            'تُعرض الأسعار بعملة دولتك المحلية (الجنيه المصري، الريال السعودي، الدرهم الإماراتي، الدينار الكويتي، الريال القطري، الدينار البحريني، الريال العماني، أو الدولار الأمريكي للدول الأخرى).',
            'تتم معالجة المدفوعات الإلكترونية بأمان عبر بوابة كاشير (Kashier) المعتمدة (بطاقات ائتمان/خصم، المحافظ الإلكترونية، Apple Pay، وGoogle Pay).',
            'بالنسبة للحجوزات الدولية أو الخليجية المعروضة بعملات أجنبية، يتم تحصيل وتسوية المبلغ بالجنيه المصري (EGP) وفقاً لسعر الصرف البنكي الحي الموضح لك قبل إتمام الدفع.',
            'داخل مصر، يتوفر أيضاً خيار التحويل عبر إنستاباي (InstaPay) مع رفع إيصال التحويل للمراجعة والاعتماد.',
          ],
        },
        {
          title: '٤. سياسة الإلغاء والاسترداد',
          items: [
            'تخضع كل خدمة لسياسة إلغاء واضحة ومعلنة قبل الدفع: مرنة (استرداد 100% قبل 24 ساعة فأكثر، و50% بين 6 و24 ساعة)، أو قياسية (استرداد 100% قبل 48 ساعة فأكثر، و50% بين 24 و48 ساعة)، أو حماية الخبير (استرداد 100% قبل 72 ساعة فأكثر، و50% بين 24 و72 ساعة).',
            'يتم تقديم طلبات الإلغاء مباشرة عبر الموقع من خلال صفحة إدارة الحجز الخاصة بك.',
            'لا يوجد استرداد في حال الإلغاء بعد انتهاء المهلة المحددة، أو في حال عدم الحضور (No-Show)، أو بعد بدء الجلسة أو إتمامها.',
            'تُرد المبالغ المستحقة عبر نفس وسيلة الدفع الأصلية خلال 7 إلى 14 يوم عمل من تاريخ الموافقة، علماً بأن توقيت ظهور المبلغ في رصيد البطاقة يختلف حسب سياسة البنك المُصدر.',
          ],
        },
        {
          title: '٥. سياسة إعادة الجدولة',
          items: [
            'يحق للعميل إعادة جدولة جلسات الاستشارات الفردية مجاناً حتى مرتين (2) قبل الموعد النهائي المسموح به لإعادة الجدولة (عادةً 24 ساعة قبل الجلسة).',
            'لا تنطبق إعادة الجدولة على ورش العمل والندوات الجماعية ذات الموعد الثابت.',
          ],
        },
        {
          title: '٦. التزامات المستخدمين والخبراء والنزاعات',
          items: [
            'يلتزم العميل والخبير بالحضور في الموعد المحدد والالتزام بالسلوك المهني المحترم.',
            'في حال حدوث مشكلة تقنية أو عدم حضور الخبير أو تقصير في مدة الجلسة، يحق للعميل تقديم بلاغ/نزاع من خلال صفحة الحجز خلال نافذة المراجعة، وتقوم الإدارة بمراجعة سجلات الحضور واتخاذ القرار العادل.',
            'تحتفظ منصة بوك بوك بالحق في تعليق أو إلغاء أي حساب يخالف هذه الشروط أو يسيء استخدام المنصة.',
          ],
        },
        {
          title: '٧. التواصل معنا',
          items: [
            'لأي استفسارات أو شكاوى بخصوص الشروط والأحكام، يمكنك التواصل معنا عبر البريد الإلكتروني: bokbok.bookings@gmail.com أو عبر صفحة التواصل بالموقع.',
          ],
        },
      ]
    : [
        {
          title: '1. Overview & Acceptance of Terms',
          items: [
            'Welcome to Bok Bok. Our platform enables clients to discover and book verified 1-on-1 expert consultations, workshops, and webinars (online or in-person).',
            'By accessing our website or completing any booking or payment, you agree to be bound by these Terms & Conditions, our Privacy Policy, and our Refund & Cancellation Policy.',
            'Services on Bok Bok are intended for adults (18 years or older) or individuals booking with legal guardian consent.',
          ],
        },
        {
          title: '2. Bookings & Service Delivery',
          items: [
            'Upon successful online payment via Kashier (or verification of an InstaPay transfer within Egypt), your booking is confirmed and full session details are emailed to you and made available on your booking management page.',
            'Online sessions are delivered digitally via Google Meet; the meeting link unlocks 15 minutes before the scheduled start time. No physical shipping or delivery fees apply.',
            'In-person sessions are delivered at the confirmed venue location specified on the service page and confirmation email.',
          ],
        },
        {
          title: '3. Pricing, Multi-Currency & Payments',
          items: [
            'Service prices are displayed in your local market currency (EGP, SAR, AED, KWD, QAR, BHD, OMR, or USD for global visitors).',
            'Online payments are securely processed through Kashier (supporting Credit/Debit Cards, Digital Wallets, Apple Pay, and Google Pay).',
            'For GCC and international bookings displayed in non-EGP currencies, transactions are settled in EGP using the live bank exchange rate displayed at checkout.',
            'Within Egypt, InstaPay manual transfers with receipt verification are also available.',
          ],
        },
        {
          title: '4. Cancellation & Refund Policy',
          items: [
            'Each service clearly specifies its cancellation policy before checkout: Flexible (100% refund 24+ hours before, 50% within 6–24 hours), Standard (100% refund 48+ hours before, 50% within 24–48 hours), or Expert Protection (100% refund 72+ hours before, 50% within 24–72 hours).',
            'Cancellation requests must be submitted directly through our website via your booking management link.',
            'No refunds are issued for cancellations outside the eligible window, missed sessions (no-shows), or after a session has started or been completed.',
            'Approved refunds are processed back to the original payment method within 7 to 14 business days. Actual posting time to your card statement depends on your issuing bank.',
          ],
        },
        {
          title: '5. Rescheduling Policy',
          items: [
            'Clients may reschedule 1-on-1 consultations up to two (2) times free of charge before the session’s rescheduling deadline (typically 24 hours prior to start time).',
            'Fixed-date group workshops and webinars are not eligible for individual rescheduling.',
          ],
        },
        {
          title: '6. Conduct, Attendance & Disputes',
          items: [
            'Both clients and experts are expected to attend on time and maintain professional, respectful conduct.',
            'If an expert does not attend or a verified technical/service issue occurs, clients can report a dispute from their booking page within the post-session review window for admin investigation and resolution.',
            'Bok Bok reserves the right to suspend or terminate accounts that violate these Terms or misuse the platform.',
          ],
        },
        {
          title: '7. Contact Us',
          items: [
            'For any questions regarding these Terms & Conditions, please contact us at bokbok.bookings@gmail.com or through our Contact page.',
          ],
        },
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
              <FileText size={14} />
              <span>{isAr ? 'السياسات القانونية' : 'Legal & Policies'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-primary">
              {isAr ? 'الشروط والأحكام' : 'Terms & Conditions'}
            </h1>
            <p className="text-xs text-muted-foreground">{lastUpdated}</p>
          </div>
        </div>

        {/* Content Sections */}
        <div className="rounded-3xl border border-border bg-surface p-6 sm:p-10 shadow-xs space-y-8">
          {sections.map((section) => (
            <section key={section.title} className="space-y-3">
              <h2 className="text-base sm:text-lg font-bold text-primary">{section.title}</h2>
              <ul className="space-y-2.5 text-xs sm:text-sm text-foreground/85 leading-relaxed list-disc ps-5">
                {section.items.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {/* Related Policies Footer Card */}
        <div className="rounded-3xl border border-border bg-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-2xl bg-secondary flex items-center justify-center text-primary shrink-0">
              <ShieldCheck size={20} />
            </div>
            <div>
              <p className="text-xs font-bold text-primary">
                {isAr ? 'هل لديك استفسار حول الشروط؟' : 'Have questions about our terms?'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {isAr
                  ? 'اطّلع أيضاً على سياسة الخصوصية وسياسة الاسترداد أو تواصل معنا.'
                  : 'Review our Privacy Policy and Refund Policy, or reach out directly.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={localeHref('/privacy')}
              className="rounded-full border border-border bg-background px-4 py-2 text-xs font-bold text-primary hover:border-accent transition"
            >
              {isAr ? 'سياسة الخصوصية' : 'Privacy Policy'}
            </Link>
            <Link
              href={localeHref('/refund-policy')}
              className="rounded-full border border-border bg-background px-4 py-2 text-xs font-bold text-primary hover:border-accent transition"
            >
              {isAr ? 'سياسة الاسترداد' : 'Refund Policy'}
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
