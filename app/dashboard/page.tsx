import React from 'react'
import Link from 'next/link'
import { cookies, headers } from 'next/headers'
import { ObjectId } from 'mongodb'
import { verifySession } from '@/lib/auth/dal'
import {
  getBookingsCollection,
  getServicesCollection,
  getExpertsCollection,
  toObjectId,
} from '@/lib/db'
import { computeSessionBounds } from '@/lib/email/scheduler'
import { computeRealizedBookingFinancials, roundMoney } from '@/lib/services/commission'
import { ReferralLinkBanner } from '@/components/dashboard/referral-link-banner'

export const dynamic = 'force-dynamic'

function getSafeHttpsUrl(value?: string): string {
  if (!value) return ''
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' ? parsed.toString() : ''
  } catch {
    return ''
  }
}

export default async function DashboardPage() {
  const session = await verifySession()
  const [headerStore, cookieStore] = await Promise.all([headers(), cookies()])
  const isAr = headerStore.get('x-bok-lang') === 'ar' || cookieStore.get('bok_lang')?.value === 'ar'
  const L = (en: string, ar: string) => (isAr ? ar : en)
  const href = (path: string) => (isAr ? `/ar${path}` : path)
  const currencyLabel = (cur?: string) => {
    const c = cur || 'EGP'
    return isAr && c === 'EGP' ? 'ج.م' : c
  }
  const statusLabel = (status: string) => {
    if (!isAr) {
      if (status === 'awaiting_payment') return 'Awaiting Payment'
      if (status === 'awaiting_verification') return 'Awaiting Verification'
      if (status === 'confirmed') return 'Confirmed'
      if (status === 'completed') return 'Completed'
      if (status === 'cancelled') return 'Cancelled'
      if (status === 'pending') return 'Pending'
      return status
    }
    if (status === 'awaiting_payment') return 'بانتظار الدفع'
    if (status === 'awaiting_verification') return 'بانتظار التحقق'
    if (status === 'confirmed') return 'مؤكد'
    if (status === 'completed') return 'مكتمل'
    if (status === 'cancelled') return 'ملغي'
    if (status === 'pending') return 'قيد الانتظار'
    return status
  }

  let expertObjId: ObjectId | null = null
  if (session.expertId) {
    try {
      expertObjId = toObjectId(session.expertId)
    } catch {
      expertObjId = null
    }
  }

  // If user is admin without explicit expertId, pick first expert or display admin redirect
  if (!expertObjId && session.role === 'admin') {
    const expertsCol = await getExpertsCollection()
    const firstExp = await expertsCol.findOne({})
    if (firstExp) {
      expertObjId = firstExp._id
    }
  }

  if (!expertObjId) {
    return (
      <div className="rounded-3xl border border-[#E2E8F0] bg-white p-10 text-center">
        <h2 className="text-xl font-bold text-[#14243b]">
          {L('No expert profile linked', 'لا يوجد ملف خبير مرتبط')}
        </h2>
        <p className="mt-2 text-xs text-[#637084]">
          {L(
            'This user account is not currently linked with an expert record.',
            'هذا الحساب غير مرتبط حالياً بملف خبير.'
          )}
        </p>
        <Link
          href={href('/onboarding')}
          className="mt-6 inline-block rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-primary hover:bg-accent-hover transition shadow-sm"
        >
          {L('Complete Onboarding', 'إكمال التسجيل')}
        </Link>
      </div>
    )
  }

  const now = new Date()
  const todayDateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)

  const bookingsCol = await getBookingsCollection()
  const servicesCol = await getServicesCollection()
  const expertsCol = await getExpertsCollection()

  const [
    expertDoc,
    pendingVerifications,
    confirmedTotal,
    allTotal,
    activeServicesCount,
    totalServicesCount,
    todayBookings,
    recentBookings,
    allExpertBookings,
    allExpertServices,
  ] = await Promise.all([
    expertsCol.findOne({ _id: expertObjId }),
    bookingsCol.countDocuments({
      expertId: expertObjId,
      status: { $in: ['awaiting_verification', 'pending'] },
    }),
    bookingsCol.countDocuments({ expertId: expertObjId, status: 'confirmed' }),
    bookingsCol.countDocuments({ expertId: expertObjId }),
    servicesCol.countDocuments({ expertId: expertObjId, isActive: true }),
    servicesCol.countDocuments({ expertId: expertObjId }),
    bookingsCol
      .find({ expertId: expertObjId, date: todayDateStr })
      .sort({ time: 1 })
      .toArray(),
    bookingsCol
      .find({ expertId: expertObjId })
      .sort({ createdAt: -1 })
      .limit(6)
      .toArray(),
    bookingsCol.find({ expertId: expertObjId }).toArray(),
    servicesCol.find({ expertId: expertObjId }).project({ commissionRates: 1 }).toArray(),
  ])

  const srvRatesMap = new Map(allExpertServices.map((s) => [s._id.toString(), s.commissionRates]))
  let totalGrossSalesEGP = 0
  let totalExpertNetProfitEGP = 0
  let totalReferralSavedEGP = 0
  for (const b of allExpertBookings) {
    const fin = computeRealizedBookingFinancials({
      booking: b,
      fallbackServiceRates: b.serviceId ? srvRatesMap.get(b.serviceId.toString()) : undefined,
    })
    if (fin.isRealizedPaid) {
      totalGrossSalesEGP = roundMoney(totalGrossSalesEGP + fin.retainedGrossSalesEGP)
      totalExpertNetProfitEGP = roundMoney(totalExpertNetProfitEGP + fin.expertNetProfitEGP)
      totalReferralSavedEGP = roundMoney(totalReferralSavedEGP + fin.referralSavedEGP)
    }
  }

  const avatarImage = expertDoc?.avatarUrl || expertDoc?.image || ''
  const displayName = expertDoc?.name || session.displayName
  const arrow = isAr ? '←' : '→'

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#E2E8F0] pb-6">
        <div className="flex items-center gap-4">
          <div className="relative size-14 shrink-0 overflow-hidden rounded-full bg-[#14243b] text-white flex items-center justify-center font-bold text-lg uppercase border border-[#E2E8F0]">
            {avatarImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarImage} alt={displayName} className="size-full object-cover" />
            ) : (
              displayName.charAt(0)
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                {L('Welcome Back', 'أهلاً بعودتك')}
              </span>
              {expertDoc?.featuredHome && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[9px] font-black text-amber-900 tracking-wider">
                  {L('FEATURED ON HOME', 'مميز في الرئيسية')}
                </span>
              )}
            </div>
            <h1 className="mt-0.5 text-3xl font-semibold tracking-tight text-[#14243b]">
              {displayName}
            </h1>
            <p className="text-xs text-[#637084] mt-0.5">
              {L('Today is', 'اليوم هو')}{' '}
              {now.toLocaleDateString(isAr ? 'ar-EG' : 'en-US', { weekday: 'long', month: 'short', day: 'numeric' })}.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href={href('/dashboard/services')}
            className="rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-bold text-[#14243b] hover:border-[#14243b]"
          >
            {L('Services', 'الخدمات')} ({activeServicesCount})
          </Link>
          <Link
            href={href('/dashboard/availability')}
            className="rounded-full bg-accent px-5 py-2 text-xs font-bold text-primary transition hover:bg-accent-hover shadow-sm"
          >
            {L('Edit Schedule', 'تعديل الجدول')}
          </Link>
        </div>
      </div>

      {/* Prompt to add first service if account has no service (consultation, webinar, or workshop) */}
      {totalServicesCount === 0 && (
        <div className="rounded-3xl border border-accent/50 bg-secondary/60 p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div>
            <span className="inline-block rounded-full bg-accent/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-primary">
              {L('Action Needed', 'إجراء مطلوب')}
            </span>
            <h2 className="mt-1.5 text-lg font-bold text-primary">
              {L(
                'Add your first service to start receiving bookings',
                'أضف خدمتك الأولى لتبدأ في استقبال الحجوزات'
              )}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {L(
                'Your account currently has no active consultation, webinar, or workshop. Create your first service offering so clients can book with you.',
                'لا يحتوي حسابك حالياً على أي استشارة أو ندوة أو ورشة عمل نشطة. أنشئ خدمتك الأولى ليتمكن العملاء من الحجز معك.'
              )}
            </p>
          </div>
          <Link
            href={href('/dashboard/services?new=1')}
            className="shrink-0 inline-flex items-center justify-center rounded-full bg-accent hover:bg-accent-hover px-6 py-3 text-xs font-bold text-primary shadow-sm transition"
          >
            {L('+ Add Your First Service', '+ أضف خدمتك الأولى')}
          </Link>
        </div>
      )}

      {/* Personal Referral Link Banner (30-Day Attribution Window) */}
      <ReferralLinkBanner expertSlugOrId={expertDoc?.slug || expertObjId.toString()} />

      {/* Sales & Net Profit Summary Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Link
          href={href('/dashboard/analytics')}
          className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-2xs hover:border-[#14243b] transition"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8b94a1]">
            {L('Total Gross Sales', 'إجمالي المبيعات')}
          </span>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-[#14243b]">
            {totalGrossSalesEGP.toLocaleString('en-US')} {currencyLabel('EGP')}
          </p>
          <p className="mt-1 text-xs text-[#637084]">
            {L('Realized paid bookings', 'الحجوزات المدفوعة المحققة')} {arrow}
          </p>
        </Link>

        <Link
          href={href('/dashboard/analytics')}
          className="rounded-3xl bg-[#14243b] p-5 text-white shadow-sm hover:bg-[#1c314f] transition"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-accent">
            {L('Your Net Profit', 'صافي أرباحك')}
          </span>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-white">
            {totalExpertNetProfitEGP.toLocaleString('en-US')} {currencyLabel('EGP')}
          </p>
          <p className="mt-1 text-xs text-white/75">
            {L('After platform commission & refunds', 'بعد عمولة المنصة والمبالغ المستردة')} {arrow}
          </p>
        </Link>

        <Link
          href={href('/dashboard/analytics')}
          className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-2xs hover:border-[#14243b] transition"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8b94a1]">
            {L('Saved via Your Referral Link', 'التوفير عبر رابط الإحالة')}
          </span>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-emerald-700">
            {totalReferralSavedEGP.toLocaleString('en-US')} {currencyLabel('EGP')}
          </p>
          <p className="mt-1 text-xs text-[#637084]">
            {L('View full sales & service report', 'عرض تقرير المبيعات والخدمات الكامل')} {arrow}
          </p>
        </Link>
      </div>

      {/* Metrics Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl bg-[#14243b] p-6 text-white shadow-sm">
          <span className="text-[10px] font-black uppercase tracking-wider text-white/50">
            {L('Pending Actions', 'إجراءات معلقة')}
          </span>
          <p className="mt-3 text-4xl font-bold">{pendingVerifications}</p>
          <p className="mt-1 text-xs text-white/70">
            {L('Receipts awaiting verification', 'إيصالات بانتظار التحقق')}
          </p>
        </div>

        <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8b94a1]">
            {L("Today's Sessions", 'جلسات اليوم')}
          </span>
          <p className="mt-3 text-4xl font-bold text-[#14243b]">{todayBookings.length}</p>
          <p className="mt-1 text-xs text-[#637084]">
            {L('Appointments for today', 'مواعيد اليوم')}
          </p>
        </div>

        <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8b94a1]">
            {L('Confirmed Sessions', 'الجلسات المؤكدة')}
          </span>
          <p className="mt-3 text-4xl font-bold text-[#14243b]">{confirmedTotal}</p>
          <p className="mt-1 text-xs text-[#637084]">
            {L('Completed or upcoming', 'المكتملة أو القادمة')}
          </p>
        </div>

        <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8b94a1]">
            {L('Active Offerings', 'الخدمات النشطة')}
          </span>
          <p className="mt-3 text-4xl font-bold text-[#14243b]">{activeServicesCount}</p>
          <p className="mt-1 text-xs text-[#637084]">
            {L('Published consultation types', 'الخدمات المنشورة والمتاحة')}
          </p>
        </div>
      </div>

      {/* Today's Schedule + Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Today's Schedule Card */}
        <div className="lg:col-span-2 rounded-3xl border border-[#E2E8F0] bg-white p-6 sm:p-7 shadow-sm">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
            <div>
              <h2 className="text-base font-bold text-[#14243b]">
                {L("Today's Booked Slots", 'مواعيد اليوم المحجوزة')}
              </h2>
              <p className="text-xs text-[#8b94a1] mt-0.5">{todayDateStr}</p>
            </div>
            <Link
              href={href('/dashboard/bookings')}
              className="text-xs font-bold text-primary hover:underline"
            >
              {L('View all bookings', 'عرض جميع الحجوزات')} {arrow}
            </Link>
          </div>

          <div className="mt-5 space-y-3">
            {todayBookings.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-xs font-bold text-[#637084]">
                  {L('No appointments scheduled for today.', 'لا توجد مواعيد مجدولة لليوم.')}
                </p>
                <p className="text-[11px] text-[#8b94a1] mt-0.5">
                  {L('Your schedule is clear.', 'جدولك فارغ اليوم.')}
                </p>
              </div>
            ) : (
              todayBookings.map((b) => {
                const safeMeet = getSafeHttpsUrl(b.googleMeetLink)
                const bounds =
                  b.sessionStartAt && b.sessionEndAt
                    ? {
                      sessionStartAt: new Date(b.sessionStartAt),
                      sessionEndAt: new Date(b.sessionEndAt),
                    }
                    : computeSessionBounds(
                      b.date,
                      b.time,
                      b.durationMinutes || 45,
                      b.timezone || 'Africa/Cairo'
                    )
                const msUntilStart = bounds.sessionStartAt.getTime() - now.getTime()
                const isSessionEnded = now >= bounds.sessionEndAt
                const isMeetUnlocked =
                  Boolean(safeMeet) && msUntilStart <= 15 * 60 * 1000 && !isSessionEnded

                return (
                  <div
                    key={b._id.toString()}
                    className="flex items-center justify-between rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4"
                  >
                    <div>
                      <span className="text-sm font-black text-[#14243b]">{b.time}</span>
                      <p className="text-xs font-bold text-[#14243b] mt-0.5">{b.clientName}</p>
                      <p className="text-[11px] text-[#637084]">
                        {(isAr ? b.serviceTitle?.ar || b.serviceTitle?.en : b.serviceTitle?.en || b.serviceTitle?.ar) || L('Consultation', 'استشارة')}
                      </p>
                    </div>
                    <div className="text-end space-y-1.5">
                      <div>
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${b.status === 'confirmed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                            }`}
                        >
                          {statusLabel(b.status)}
                        </span>
                      </div>
                      {isMeetUnlocked ? (
                        <div>
                          <a
                            href={`/api/bookings/${b._id.toString()}/join`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block rounded-full bg-emerald-600 px-3 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                          >
                            {L('Join Meet ↗', 'انضمام للاجتماع ↗')}
                          </a>
                        </div>
                      ) : b.status === 'confirmed' && !isSessionEnded ? (
                        <div>
                          <span className="inline-block rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-900">
                            {L('Meet link unlocks 15m before session', 'يُفتح رابط الاجتماع قبل الجلسة بـ 15 دقيقة')}
                          </span>
                        </div>
                      ) : null}
                      <p className="text-xs font-bold text-[#14243b]">
                        {b.amount ? `${b.amount} ${currencyLabel(b.currency)}` : ''}
                      </p>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* Quick Tools */}
        <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 sm:p-7 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-[#14243b]">
              {L('Quick Management', 'إدارة سريعة')}
            </h2>
            <p className="text-xs text-[#8b94a1] mt-0.5">
              {L('Shortcuts for your day-to-day', 'اختصارات لأعمالك اليومية')}
            </p>

            <div className="mt-5 space-y-2.5">
              <Link
                href={href('/dashboard/services')}
                className="block rounded-2xl border border-[#E2E8F0] p-3.5 hover:border-[#14243b] transition"
              >
                <p className="text-xs font-bold text-[#14243b]">
                  {L('Add or Edit Services', 'إضافة أو تعديل الخدمات')}
                </p>
                <p className="text-[11px] text-[#637084] mt-0.5">
                  {L(
                    'Update session prices, durations, and descriptions.',
                    'تحديث أسعار الجلسات ومدتها وتفاصيلها.'
                  )}
                </p>
              </Link>

              <Link
                href={href('/dashboard/availability')}
                className="block rounded-2xl border border-[#E2E8F0] p-3.5 hover:border-[#14243b] transition"
              >
                <p className="text-xs font-bold text-[#14243b]">
                  {L('Adjust Working Hours', 'تعديل ساعات العمل')}
                </p>
                <p className="text-[11px] text-[#637084] mt-0.5">
                  {L(
                    'Enable/disable days, set custom shifts and lunch breaks.',
                    'تفعيل أو تعطيل الأيام وتحديد فترات العمل والراحة.'
                  )}
                </p>
              </Link>

              <Link
                href={href('/dashboard/profile')}
                className="block rounded-2xl border border-[#E2E8F0] p-3.5 hover:border-[#14243b] transition"
              >
                <p className="text-xs font-bold text-[#14243b]">
                  {L('Info', 'المعلومات والإعدادات')}
                </p>
                <p className="text-[11px] text-[#637084] mt-0.5">
                  {L(
                    'Manage your account info, payout methods, certificates, and verification details.',
                    'إدارة بيانات حسابك وطرق استلام الأرباح والشهادات وبيانات التوثيق.'
                  )}
                </p>
              </Link>
            </div>
          </div>

          {expertDoc?.slug && (
            <div className="mt-6 pt-4 border-t border-[#E2E8F0]">
              <Link
                href={href(`/experts/${expertDoc.slug}`)}
                target="_blank"
                className="w-full inline-flex items-center justify-center rounded-full bg-[#F8FAFC] border border-[#E2E8F0] py-2.5 text-xs font-bold text-[#14243b] hover:bg-white hover:border-[#14243b] transition"
              >
                {L('Open Live Booking Page ↗', 'فتح صفحة الحجز العامة ↗')}
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Recent Bookings Table */}
      <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 sm:p-7 shadow-sm">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
          <div>
            <h2 className="text-base font-bold text-[#14243b]">
              {L('Recent Bookings', 'أحدث الحجوزات')}
            </h2>
            <p className="text-xs text-[#8b94a1] mt-0.5">
              {L('Latest client appointment submissions', 'آخر طلبات حجز المواعيد من العملاء')}
            </p>
          </div>
          <Link
            href={href('/dashboard/bookings')}
            className="text-xs font-bold text-primary hover:underline"
          >
            {L('Manage all', 'إدارة الكل')} ({allTotal}) {arrow}
          </Link>
        </div>

        <div className="mt-4 overflow-x-auto">
          {recentBookings.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#8b94a1]">
              {L('No bookings registered yet.', 'لا توجد حجوزات مسجلة حتى الآن.')}
            </p>
          ) : (
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-[#F1F5F9] text-[#8b94a1]">
                  <th className="pb-3 font-semibold text-start">{L('Ref', 'المرجع')}</th>
                  <th className="pb-3 font-semibold text-start">{L('Client', 'العميل')}</th>
                  <th className="pb-3 font-semibold text-start">{L('Date & Time', 'التاريخ والوقت')}</th>
                  <th className="pb-3 font-semibold text-start">{L('Service', 'الخدمة')}</th>
                  <th className="pb-3 font-semibold text-start">{L('Price', 'السعر')}</th>
                  <th className="pb-3 font-semibold text-start">{L('Status', 'الحالة')}</th>
                  <th className="pb-3 font-semibold text-start">{L('Google Meet', 'جوجل ميت')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {recentBookings.map((b) => {
                  const safeMeet = getSafeHttpsUrl(b.googleMeetLink)
                  const bounds =
                    b.sessionStartAt && b.sessionEndAt
                      ? {
                        sessionStartAt: new Date(b.sessionStartAt),
                        sessionEndAt: new Date(b.sessionEndAt),
                      }
                      : computeSessionBounds(
                        b.date,
                        b.time,
                        b.durationMinutes || 45,
                        b.timezone || 'Africa/Cairo'
                      )
                  const msUntilStart = bounds.sessionStartAt.getTime() - now.getTime()
                  const isSessionEnded = now >= bounds.sessionEndAt
                  const isMeetUnlocked =
                    Boolean(safeMeet) && msUntilStart <= 15 * 60 * 1000 && !isSessionEnded

                  return (
                    <tr key={b._id.toString()} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 font-mono font-bold text-[#14243b]">
                        {b.reference || b._id.toString().slice(-6).toUpperCase()}
                      </td>
                      <td className="py-3">
                        <p className="font-bold text-[#14243b]">{b.clientName}</p>
                      </td>
                      <td className="py-3 font-medium text-[#637084]">
                        {b.date} {L('at', 'الساعة')} {b.time}
                      </td>
                      <td className="py-3 font-medium text-[#14243b]">
                        {(isAr ? b.serviceTitle?.ar || b.serviceTitle?.en : b.serviceTitle?.en || b.serviceTitle?.ar) || L('General Session', 'جلسة عامة')}
                      </td>
                      <td className="py-3 font-bold text-[#14243b]">
                        {b.amount ? `${b.amount} ${currencyLabel(b.currency)}` : '—'}
                      </td>
                      <td className="py-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${b.status === 'confirmed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : b.status === 'awaiting_payment'
                              ? 'bg-amber-100 text-amber-800'
                              : b.status === 'awaiting_verification'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-neutral-100 text-neutral-700'
                            }`}
                        >
                          {statusLabel(b.status)}
                        </span>
                      </td>
                      <td className="py-3">
                        {isMeetUnlocked ? (
                          <a
                            href={`/api/bookings/${b._id.toString()}/join`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                          >
                            {L('Join Meet ↗', 'انضمام للاجتماع ↗')}
                          </a>
                        ) : b.status === 'confirmed' && !isSessionEnded ? (
                          <span className="text-[10px] font-semibold text-amber-800">
                            {L('Meeting link unlocks 15m before session', 'يُفتح رابط الاجتماع قبل الجلسة بـ 15 دقيقة')}
                          </span>
                        ) : (
                          <span className="text-[11px] text-[#8b94a1]">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
