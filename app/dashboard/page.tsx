import React from 'react'
import Link from 'next/link'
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
        <h2 className="text-xl font-bold text-[#14243b]">No expert profile linked</h2>
        <p className="mt-2 text-xs text-[#637084]">
          This user account is not currently linked with an expert record.
        </p>
        <Link
          href="/onboarding"
          className="mt-6 inline-block rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-primary hover:bg-accent-hover transition shadow-sm"
        >
          Complete Onboarding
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
                Welcome Back
              </span>
              {expertDoc?.featuredHome && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[9px] font-black text-amber-900 tracking-wider">
                  FEATURED ON HOME
                </span>
              )}
            </div>
            <h1 className="mt-0.5 text-3xl font-semibold tracking-tight text-[#14243b]">
              {displayName}
            </h1>
            <p className="text-xs text-[#637084] mt-0.5">
              Today is{' '}
              {now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/dashboard/services"
            className="rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-bold text-[#14243b] hover:border-[#14243b]"
          >
            Services ({activeServicesCount})
          </Link>
          <Link
            href="/dashboard/availability"
            className="rounded-full bg-accent px-5 py-2 text-xs font-bold text-primary transition hover:bg-accent-hover shadow-sm"
          >
            Edit Schedule
          </Link>
        </div>
      </div>

      {/* Prompt to add first service if account has no service (consultation, webinar, or workshop) */}
      {totalServicesCount === 0 && (
        <div className="rounded-3xl border border-accent/50 bg-secondary/60 p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div>
            <span className="inline-block rounded-full bg-accent/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-primary">
              Action Needed
            </span>
            <h2 className="mt-1.5 text-lg font-bold text-primary">
              Add your first service to start receiving bookings
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Your account currently has no active consultation, webinar, or workshop. Create your first service offering so clients can book with you.
            </p>
          </div>
          <Link
            href="/dashboard/services?new=1"
            className="shrink-0 inline-flex items-center justify-center rounded-full bg-accent hover:bg-accent-hover px-6 py-3 text-xs font-bold text-primary shadow-sm transition"
          >
            + Add Your First Service
          </Link>
        </div>
      )}

      {/* Personal Referral Link Banner (30-Day Attribution Window) */}
      <ReferralLinkBanner expertSlugOrId={expertDoc?.slug || expertObjId.toString()} />

      {/* Sales & Net Profit Summary Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Link
          href="/dashboard/analytics"
          className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-2xs hover:border-[#14243b] transition"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8b94a1]">
            Total Gross Sales
          </span>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-[#14243b]">
            {totalGrossSalesEGP.toLocaleString('en-US')} EGP
          </p>
          <p className="mt-1 text-xs text-[#637084]">Realized paid bookings →</p>
        </Link>

        <Link
          href="/dashboard/analytics"
          className="rounded-3xl bg-[#14243b] p-5 text-white shadow-sm hover:bg-[#1c314f] transition"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-accent">
            Your Net Profit
          </span>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-white">
            {totalExpertNetProfitEGP.toLocaleString('en-US')} EGP
          </p>
          <p className="mt-1 text-xs text-white/75">After platform commission & refunds →</p>
        </Link>

        <Link
          href="/dashboard/analytics"
          className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-2xs hover:border-[#14243b] transition"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8b94a1]">
            Saved via Your Referral Link
          </span>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-emerald-700">
            {totalReferralSavedEGP.toLocaleString('en-US')} EGP
          </p>
          <p className="mt-1 text-xs text-[#637084]">View full sales & service report →</p>
        </Link>
      </div>

      {/* Metrics Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl bg-[#14243b] p-6 text-white shadow-sm">
          <span className="text-[10px] font-black uppercase tracking-wider text-white/50">
            Pending Actions
          </span>
          <p className="mt-3 text-4xl font-bold">{pendingVerifications}</p>
          <p className="mt-1 text-xs text-white/70">Receipts awaiting verification</p>
        </div>

        <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8b94a1]">
            Today&apos;s Sessions
          </span>
          <p className="mt-3 text-4xl font-bold text-[#14243b]">{todayBookings.length}</p>
          <p className="mt-1 text-xs text-[#637084]">Appointments for today</p>
        </div>

        <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8b94a1]">
            Confirmed Sessions
          </span>
          <p className="mt-3 text-4xl font-bold text-[#14243b]">{confirmedTotal}</p>
          <p className="mt-1 text-xs text-[#637084]">Completed or upcoming</p>
        </div>

        <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8b94a1]">
            Active Offerings
          </span>
          <p className="mt-3 text-4xl font-bold text-[#14243b]">{activeServicesCount}</p>
          <p className="mt-1 text-xs text-[#637084]">Published consultation types</p>
        </div>
      </div>

      {/* Today's Schedule + Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Today's Schedule Card */}
        <div className="lg:col-span-2 rounded-3xl border border-[#E2E8F0] bg-white p-6 sm:p-7 shadow-sm">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
            <div>
              <h2 className="text-base font-bold text-[#14243b]">Today&apos;s Booked Slots</h2>
              <p className="text-xs text-[#8b94a1] mt-0.5">{todayDateStr}</p>
            </div>
            <Link
              href="/dashboard/bookings"
              className="text-xs font-bold text-primary hover:underline"
            >
              View all bookings →
            </Link>
          </div>

          <div className="mt-5 space-y-3">
            {todayBookings.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-xs font-bold text-[#637084]">
                  No appointments scheduled for today.
                </p>
                <p className="text-[11px] text-[#8b94a1] mt-0.5">Your schedule is clear.</p>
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
                        {b.serviceTitle?.en || 'Consultation'}
                      </p>
                    </div>
                    <div className="text-right space-y-1.5">
                      <div>
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${b.status === 'confirmed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                            }`}
                        >
                          {b.status}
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
                            Join Meet ↗
                          </a>
                        </div>
                      ) : b.status === 'confirmed' && !isSessionEnded ? (
                        <div>
                          <span className="inline-block rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-900">
                            Meet link unlocks 15m before session
                          </span>
                        </div>
                      ) : null}
                      <p className="text-xs font-bold text-[#14243b]">
                        {b.amount ? `${b.amount} ${b.currency || 'EGP'}` : ''}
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
            <h2 className="text-base font-bold text-[#14243b]">Quick Management</h2>
            <p className="text-xs text-[#8b94a1] mt-0.5">Shortcuts for your day-to-day</p>

            <div className="mt-5 space-y-2.5">
              <Link
                href="/dashboard/services"
                className="block rounded-2xl border border-[#E2E8F0] p-3.5 hover:border-[#14243b] transition"
              >
                <p className="text-xs font-bold text-[#14243b]">Add or Edit Services</p>
                <p className="text-[11px] text-[#637084] mt-0.5">
                  Update session prices, durations, and descriptions.
                </p>
              </Link>

              <Link
                href="/dashboard/availability"
                className="block rounded-2xl border border-[#E2E8F0] p-3.5 hover:border-[#14243b] transition"
              >
                <p className="text-xs font-bold text-[#14243b]">Adjust Working Hours</p>
                <p className="text-[11px] text-[#637084] mt-0.5">
                  Enable/disable days, set custom shifts and lunch breaks.
                </p>
              </Link>

              <Link
                href="/dashboard/profile"
                className="block rounded-2xl border border-[#E2E8F0] p-3.5 hover:border-[#14243b] transition"
              >
                <p className="text-xs font-bold text-[#14243b]">Info</p>
                <p className="text-[11px] text-[#637084] mt-0.5">
                  Manage your account info, payout methods, certificates, and verification details.
                </p>
              </Link>
            </div>
          </div>

          {expertDoc?.slug && (
            <div className="mt-6 pt-4 border-t border-[#E2E8F0]">
              <Link
                href={`/experts/${expertDoc.slug}`}
                target="_blank"
                className="w-full inline-flex items-center justify-center rounded-full bg-[#F8FAFC] border border-[#E2E8F0] py-2.5 text-xs font-bold text-[#14243b] hover:bg-white hover:border-[#14243b] transition"
              >
                Open Live Booking Page ↗
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Recent Bookings Table */}
      <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 sm:p-7 shadow-sm">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
          <div>
            <h2 className="text-base font-bold text-[#14243b]">Recent Bookings</h2>
            <p className="text-xs text-[#8b94a1] mt-0.5">Latest client appointment submissions</p>
          </div>
          <Link
            href="/dashboard/bookings"
            className="text-xs font-bold text-primary hover:underline"
          >
            Manage all ({allTotal}) →
          </Link>
        </div>

        <div className="mt-4 overflow-x-auto">
          {recentBookings.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#8b94a1]">No bookings registered yet.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#F1F5F9] text-[#8b94a1]">
                  <th className="pb-3 font-semibold">Ref</th>
                  <th className="pb-3 font-semibold">Client</th>
                  <th className="pb-3 font-semibold">Date & Time</th>
                  <th className="pb-3 font-semibold">Service</th>
                  <th className="pb-3 font-semibold">Price</th>
                  <th className="pb-3 font-semibold">Status</th>
                  <th className="pb-3 font-semibold">Google Meet</th>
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
                        {b.date} at {b.time}
                      </td>
                      <td className="py-3 font-medium text-[#14243b]">
                        {b.serviceTitle?.en || 'General Session'}
                      </td>
                      <td className="py-3 font-bold text-[#14243b]">
                        {b.amount ? `${b.amount} ${b.currency || 'EGP'}` : '—'}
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
                          {b.status === 'awaiting_payment'
                            ? 'Awaiting Payment'
                            : b.status === 'awaiting_verification'
                              ? 'Awaiting Verification'
                              : b.status === 'confirmed'
                                ? 'Confirmed'
                                : b.status}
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
                            Join Meet ↗
                          </a>
                        ) : b.status === 'confirmed' && !isSessionEnded ? (
                          <span className="text-[10px] font-semibold text-amber-800">
                            Unlocks 15m before session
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
