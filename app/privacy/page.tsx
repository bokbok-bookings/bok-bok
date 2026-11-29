'use client'

import React from 'react'
import Link from 'next/link'
import { ShieldCheck, Lock, ArrowLeft, Mail } from 'lucide-react'
import { useLanguage } from '@/lib/i18n/language-context'

export default function PrivacyPolicyPage() {
  const { isAr, localeHref } = useLanguage()

  const lastUpdated = isAr ? 'آخر تحديث: نوفمبر 2026' : 'Last updated: November 2026'

  const sections = isAr
    ? [
        {
          title: '١. المعلومات التي نجمعها',
          items: [
            'بيانات التواصل والحساب: الاسم الكامل، البريد الإلكتروني، رقم الهاتف أو الواتساب عند إنشاء حساب أو إتمام حجز.',
            'تفاصيل الحجز والجلسات: الخدمة المختارة، التاريخ والوقت، وإجابات الأسئلة التحضيرية أو الملفات التي ترفعها اختيارياً لمساعدة الخبير.',
            'البيانات الجغرافية والتقنية: الدولة التقريبية لعرض الأسعار والعملات المحلية المناسبة لمنطقتك، وملفات تعريف الارتباط (Cookies) الأساسية للجلسة واللغة.',
          ],
        },
        {
          title: '٢. كيفية استخدام بياناتك',
          items: [
            'معالجة وتأكيد الحجوزات وإنشاء روابط جلسات Google Meet وإرسال رسائل التأكيد والتذكير عبر البريد الإلكتروني.',
            'تمكين الخبير من التحضير لجلستك والتواصل الإداري بشأن إعادة الجدولة أو الدعم الفني أو طلبات الاسترداد.',
            'تحسين جودة المنصة ومنع الاحتيال وضمان أمان المعاملات.',
          ],
        },
        {
          title: '٣. أمان المدفوعات والبيانات المالية',
          items: [
            'تتم جميع عمليات الدفع بالبطاقات البنكية والمحافظ الإلكترونية عبر بوابة كاشير (Kashier) المعتمدة والمتوافقة مع معايير أمان بيانات بطاقات الدفع (PCI-DSS).',
            'لا تقوم منصة بوك بوك أبداً بتخزين أو الاطلاع على أرقام بطاقتك البنكية أو رمز الأمان (CVV). نحتفظ فقط برقم مرجع العملية وحالة الدفع لتأكيد حجزك وإدارة طلبات الاسترداد.',
          ],
        },
        {
          title: '٤. مشاركة البيانات مع أطراف ثالثة',
          items: [
            'نحن لا نبيع أو نؤجر بياناتك الشخصية لأي طرف ثالث.',
            'نشارك فقط الحد الأدنى اللازم من البيانات مع الخبير الذي حجزت معه (الاسم، تفاصيل الجلسة، وإجابات الاستمارة التحضيرية) ومع مزودي الخدمة الأساسيين لتشغيل المنصة مثل بوابة الدفع (Kashier)، وGoogle Calendar/Meet، وCloudinary للملفات المرفوعة.',
          ],
        },
        {
          title: '٥. ملفات تعريف الارتباط (Cookies)',
          items: [
            'نستخدم ملفات تعريف الارتباط الأساسية لحفظ جلسة تسجيل الدخول، وتفضيل اللغة (العربية/الإنجليزية)، والسوق والعملة المختارة لتقديم تجربة متسقة أثناء تصفحك.',
          ],
        },
        {
          title: '٦. حقوقك والاحتفاظ بالبيانات',
          items: [
            'نحتفظ بسجلات الحجوزات والمدفوعات للمدة اللازمة لتقديم الخدمة والامتثال للمتطلبات القانونية والمحاسبية.',
            'يحق لك طلب الوصول إلى بياناتك الشخصية أو تصحيحها أو حذف حسابك في أي وقت عبر مراسلتنا على البريد الإلكتروني: bokbok.bookings@gmail.com.',
          ],
        },
      ]
    : [
        {
          title: '1. Information We Collect',
          items: [
            'Account & Contact Information: Full name, email address, and phone/WhatsApp number provided when creating an account or booking a session.',
            'Booking & Intake Information: Selected service, session date/time, and any intake answers or documents you optionally upload to help the expert prepare.',
            'Location & Technical Data: Approximate country/region to display accurate local pricing and currencies, plus essential session and language cookies.',
          ],
        },
        {
          title: '2. How We Use Your Information',
          items: [
            'To process and confirm bookings, generate Google Meet links, and send transactional confirmation and reminder emails.',
            'To enable your chosen expert to prepare for your session and to support rescheduling, refund requests, and customer inquiries.',
            'To maintain platform security, prevent fraud, and improve service quality.',
          ],
        },
        {
          title: '3. Payment Security',
          items: [
            'All online card and wallet payments are processed securely through Kashier, a PCI-DSS compliant payment gateway.',
            'Bok Bok never stores or has access to your full credit/debit card number or CVV. We only store transaction references, amounts, and payment statuses required for booking confirmation and refund processing.',
          ],
        },
        {
          title: '4. Sharing of Information',
          items: [
            'We never sell or rent your personal data to third parties.',
            'We share only the necessary booking details with the expert you book (your name, session time, and intake responses) and trusted infrastructure providers strictly needed to operate the platform (Kashier for payments, Google Calendar/Meet for online sessions, and Cloudinary for uploaded files).',
          ],
        },
        {
          title: '5. Cookies & Preferences',
          items: [
            'We use essential cookies to keep you signed in, remember your language preference (Arabic/English), and preserve your detected market/currency throughout your browsing journey.',
          ],
        },
        {
          title: '6. Data Retention & Your Rights',
          items: [
            'We retain booking and transaction records as needed to provide our services and meet legal or accounting obligations.',
            'You may request access to, correction of, or deletion of your personal data at any time by emailing bokbok.bookings@gmail.com.',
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
              <Lock size={14} />
              <span>{isAr ? 'حماية البيانات والخصوصية' : 'Data Protection & Privacy'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-primary">
              {isAr ? 'سياسة الخصوصية' : 'Privacy Policy'}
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
                {isAr ? 'خصوصيتك أولويتنا' : 'Your privacy matters to us'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {isAr
                  ? 'لأي استفسار حول بياناتك، تواصل معنا في أي وقت.'
                  : 'Reach out anytime with questions about your personal data.'}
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
