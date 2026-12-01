import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import {
  getBookingsCollection,
  getServicesCollection,
  getExpertsCollection,
  toObjectId,
} from '@/lib/db'
import { getSession } from '@/lib/auth/session'
import {
  computeRealizedBookingFinancials,
  getExternalSourceLabel,
  normalizeCommissionRates,
  roundMoney,
} from '@/lib/services/commission'

export const dynamic = 'force-dynamic'

type RangeKey = '7d' | '30d' | '90d' | 'all'

function getRangeCutoff(range: RangeKey): Date | null {
  const now = Date.now()
  if (range === '7d') return new Date(now - 7 * 24 * 60 * 60 * 1000)
  if (range === '30d') return new Date(now - 30 * 24 * 60 * 60 * 1000)
  if (range === '90d') return new Date(now - 90 * 24 * 60 * 60 * 1000)
  return null
}

/**
 * GET /api/analytics/earnings?range=7d|30d|90d|all&expertId=...
 *
 * Role-aware financial analytics:
 * - Admin: Platform-wide GMV sales, Bok Bok net profit (commissions retained),
 *   expert net payouts, referral vs marketplace split, per-service & per-expert breakdowns.
 * - Expert: Own gross sales, net profit (after platform fee & refunds),
 *   commission saved via direct referral links, per-service breakdown & monthly trend.
 */
export async function GET(request: Request) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const isAdmin = session.role === 'admin'
    const isExpert = session.role === 'expert'
    if (!isAdmin && !isExpert) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const rawRange = (searchParams.get('range') || 'all').toLowerCase()
    const range: RangeKey =
      rawRange === '7d' || rawRange === '30d' || rawRange === '90d' ? rawRange : 'all'
    const cutoff = getRangeCutoff(range)

    let targetExpertId: ObjectId | null = null
    if (isExpert) {
      if (!session.expertId || !ObjectId.isValid(session.expertId)) {
        return NextResponse.json(
          { success: false, error: 'No expert profile linked to this account' },
          { status: 403 },
        )
      }
      targetExpertId = toObjectId(session.expertId)
    } else if (isAdmin) {
      const queryExpertId = searchParams.get('expertId')
      if (queryExpertId && ObjectId.isValid(queryExpertId)) {
        targetExpertId = toObjectId(queryExpertId)
      }
    }

    const [bookingsCol, servicesCol, expertsCol] = await Promise.all([
      getBookingsCollection(),
      getServicesCollection(),
      getExpertsCollection(),
    ])

    const bookingFilter: Record<string, any> = {}
    if (targetExpertId) {
      bookingFilter.expertId = targetExpertId
    }
    if (cutoff) {
      bookingFilter.createdAt = { $gte: cutoff }
    }

    const serviceFilter: Record<string, any> = targetExpertId ? { expertId: targetExpertId } : {}

    const [bookings, services, experts] = await Promise.all([
      bookingsCol.find(bookingFilter).sort({ createdAt: -1 }).toArray(),
      servicesCol.find(serviceFilter).toArray(),
      isAdmin
        ? expertsCol.find({}).project({ name: 1, slug: 1, role: 1 }).toArray()
        : targetExpertId
          ? expertsCol.find({ _id: targetExpertId }).project({ name: 1, slug: 1, role: 1 }).toArray()
          : Promise.resolve([]),
    ])

    const serviceMap = new Map(services.map((s) => [s._id.toString(), s]))
    const expertMap = new Map(experts.map((e) => [e._id.toString(), e]))

    // Aggregators
    let totalGrossSalesEGP = 0
    let bokBokNetProfitEGP = 0
    let expertNetProfitEGP = 0
    let totalRefundedEGP = 0
    let totalPendingPipelineEGP = 0
    let totalReferralSavedEGP = 0

    let paidBookingsCount = 0
    let freeConfirmedCount = 0
    let pendingBookingsCount = 0
    let refundedBookingsCount = 0

    const sourceSplit = {
      platform: {
        bookingsCount: 0,
        grossSalesEGP: 0,
        bokBokNetProfitEGP: 0,
        expertNetProfitEGP: 0,
      },
      expert_referral: {
        bookingsCount: 0,
        grossSalesEGP: 0,
        bokBokNetProfitEGP: 0,
        expertNetProfitEGP: 0,
        referralSavedEGP: 0,
      },
      external: {
        bookingsCount: 0,
        grossSalesEGP: 0,
        bokBokNetProfitEGP: 0,
        expertNetProfitEGP: 0,
        byChannel: {} as Record<
          string,
          { source: string; label: string; bookingsCount: number; grossSalesEGP: number }
        >,
      },
    }

    interface ServiceAcc {
      serviceId: string
      titleEn: string
      titleAr: string
      slug: string
      expertId: string
      expertName: string
      expertReferralPercent: number
      platformPercent: number
      paidBookingsCount: number
      referralBookingsCount: number
      marketplaceBookingsCount: number
      grossSalesEGP: number
      bokBokNetProfitEGP: number
      expertNetProfitEGP: number
      referralSavedEGP: number
    }

    const serviceStatsMap = new Map<string, ServiceAcc>()
    for (const srv of services) {
      const rates = normalizeCommissionRates(srv.commissionRates)
      const exp = expertMap.get(srv.expertId.toString())
      serviceStatsMap.set(srv._id.toString(), {
        serviceId: srv._id.toString(),
        titleEn: srv.title?.en || srv.title?.ar || 'Untitled Service',
        titleAr: srv.title?.ar || srv.title?.en || 'خدمة بدون عنوان',
        slug: srv.slug || srv._id.toString(),
        expertId: srv.expertId.toString(),
        expertName: exp?.name || 'Expert',
        expertReferralPercent: rates.expertReferralPercent,
        platformPercent: rates.platformPercent,
        paidBookingsCount: 0,
        referralBookingsCount: 0,
        marketplaceBookingsCount: 0,
        grossSalesEGP: 0,
        bokBokNetProfitEGP: 0,
        expertNetProfitEGP: 0,
        referralSavedEGP: 0,
      })
    }

    interface ExpertAcc {
      expertId: string
      expertName: string
      expertSlug: string
      paidBookingsCount: number
      referralBookingsCount: number
      marketplaceBookingsCount: number
      grossSalesEGP: number
      bokBokNetProfitEGP: number
      expertNetProfitEGP: number
    }

    const expertStatsMap = new Map<string, ExpertAcc>()

    const monthlyMap = new Map<
      string,
      {
        month: string
        grossSalesEGP: number
        bokBokNetProfitEGP: number
        expertNetProfitEGP: number
        bookingsCount: number
      }
    >()

    for (const b of bookings) {
      const srvIdStr = b.serviceId?.toString() || 'unlinked'
      const expIdStr = b.expertId?.toString() || 'unknown'
      const srv = serviceMap.get(srvIdStr)
      const exp = expertMap.get(expIdStr)

      // Free confirmed bookings count tracking
      const isFreeConfirmed =
        b.status === 'confirmed' && (!b.amount || Number(b.amount) === 0)
      if (isFreeConfirmed) {
        freeConfirmedCount++
      }

      const fin = computeRealizedBookingFinancials({
        booking: b,
        fallbackServiceRates: srv?.commissionRates,
      })

      if (fin.isPendingPipeline) {
        pendingBookingsCount++
        totalPendingPipelineEGP = roundMoney(totalPendingPipelineEGP + fin.originalGrossEGP)
      }

      if (fin.isRefundedOrPartiallyRefunded) {
        refundedBookingsCount++
        totalRefundedEGP = roundMoney(totalRefundedEGP + fin.refundedAmountEGP)
      }

      if (!fin.isRealizedPaid) continue

      paidBookingsCount++
      totalGrossSalesEGP = roundMoney(totalGrossSalesEGP + fin.retainedGrossSalesEGP)
      bokBokNetProfitEGP = roundMoney(bokBokNetProfitEGP + fin.bokBokNetProfitEGP)
      expertNetProfitEGP = roundMoney(expertNetProfitEGP + fin.expertNetProfitEGP)
      totalReferralSavedEGP = roundMoney(totalReferralSavedEGP + fin.referralSavedEGP)

      if (fin.isExternalBooking) {
        sourceSplit.external.bookingsCount++
        sourceSplit.external.grossSalesEGP = roundMoney(
          sourceSplit.external.grossSalesEGP + fin.retainedGrossSalesEGP,
        )
        sourceSplit.external.bokBokNetProfitEGP = 0
        sourceSplit.external.expertNetProfitEGP = roundMoney(
          sourceSplit.external.expertNetProfitEGP + fin.expertNetProfitEGP,
        )
        const channelKey = b.externalSource || 'other'
        const channelLabel = getExternalSourceLabel(b.externalSource, b.externalSourceLabel, 'en')
        const existingChannel = sourceSplit.external.byChannel[channelKey] || {
          source: channelKey,
          label: channelLabel,
          bookingsCount: 0,
          grossSalesEGP: 0,
        }
        existingChannel.bookingsCount++
        existingChannel.grossSalesEGP = roundMoney(
          existingChannel.grossSalesEGP + fin.retainedGrossSalesEGP,
        )
        sourceSplit.external.byChannel[channelKey] = existingChannel
      } else if (fin.acquisitionSource === 'expert_referral') {
        sourceSplit.expert_referral.bookingsCount++
        sourceSplit.expert_referral.grossSalesEGP = roundMoney(
          sourceSplit.expert_referral.grossSalesEGP + fin.retainedGrossSalesEGP,
        )
        sourceSplit.expert_referral.bokBokNetProfitEGP = roundMoney(
          sourceSplit.expert_referral.bokBokNetProfitEGP + fin.bokBokNetProfitEGP,
        )
        sourceSplit.expert_referral.expertNetProfitEGP = roundMoney(
          sourceSplit.expert_referral.expertNetProfitEGP + fin.expertNetProfitEGP,
        )
        sourceSplit.expert_referral.referralSavedEGP = roundMoney(
          sourceSplit.expert_referral.referralSavedEGP + fin.referralSavedEGP,
        )
      } else {
        sourceSplit.platform.bookingsCount++
        sourceSplit.platform.grossSalesEGP = roundMoney(
          sourceSplit.platform.grossSalesEGP + fin.retainedGrossSalesEGP,
        )
        sourceSplit.platform.bokBokNetProfitEGP = roundMoney(
          sourceSplit.platform.bokBokNetProfitEGP + fin.bokBokNetProfitEGP,
        )
        sourceSplit.platform.expertNetProfitEGP = roundMoney(
          sourceSplit.platform.expertNetProfitEGP + fin.expertNetProfitEGP,
        )
      }

      // Per-Service rollup
      let srvEntry = serviceStatsMap.get(srvIdStr)
      if (!srvEntry) {
        const rates = normalizeCommissionRates(srv?.commissionRates)
        srvEntry = {
          serviceId: srvIdStr,
          titleEn: b.serviceTitle?.en || b.serviceTitle?.ar || 'Direct Session',
          titleAr: b.serviceTitle?.ar || b.serviceTitle?.en || 'جلسة مباشرة',
          slug: srv?.slug || srvIdStr,
          expertId: expIdStr,
          expertName: exp?.name || 'Expert',
          expertReferralPercent: rates.expertReferralPercent,
          platformPercent: rates.platformPercent,
          paidBookingsCount: 0,
          referralBookingsCount: 0,
          marketplaceBookingsCount: 0,
          grossSalesEGP: 0,
          bokBokNetProfitEGP: 0,
          expertNetProfitEGP: 0,
          referralSavedEGP: 0,
        }
        serviceStatsMap.set(srvIdStr, srvEntry)
      }
      srvEntry.paidBookingsCount++
      if (!fin.isExternalBooking) {
        if (fin.acquisitionSource === 'expert_referral') {
          srvEntry.referralBookingsCount++
        } else {
          srvEntry.marketplaceBookingsCount++
        }
      }
      srvEntry.grossSalesEGP = roundMoney(srvEntry.grossSalesEGP + fin.retainedGrossSalesEGP)
      srvEntry.bokBokNetProfitEGP = roundMoney(
        srvEntry.bokBokNetProfitEGP + fin.bokBokNetProfitEGP,
      )
      srvEntry.expertNetProfitEGP = roundMoney(
        srvEntry.expertNetProfitEGP + fin.expertNetProfitEGP,
      )
      srvEntry.referralSavedEGP = roundMoney(srvEntry.referralSavedEGP + fin.referralSavedEGP)

      // Per-Expert rollup (for Admin)
      if (isAdmin) {
        let expEntry = expertStatsMap.get(expIdStr)
        if (!expEntry) {
          expEntry = {
            expertId: expIdStr,
            expertName: exp?.name || b.expertSlug || 'Expert',
            expertSlug: exp?.slug || b.expertSlug || expIdStr,
            paidBookingsCount: 0,
            referralBookingsCount: 0,
            marketplaceBookingsCount: 0,
            grossSalesEGP: 0,
            bokBokNetProfitEGP: 0,
            expertNetProfitEGP: 0,
          }
          expertStatsMap.set(expIdStr, expEntry)
        }
        expEntry.paidBookingsCount++
        if (!fin.isExternalBooking) {
          if (fin.acquisitionSource === 'expert_referral') {
            expEntry.referralBookingsCount++
          } else {
            expEntry.marketplaceBookingsCount++
          }
        }
        expEntry.grossSalesEGP = roundMoney(expEntry.grossSalesEGP + fin.retainedGrossSalesEGP)
        expEntry.bokBokNetProfitEGP = roundMoney(
          expEntry.bokBokNetProfitEGP + fin.bokBokNetProfitEGP,
        )
        expEntry.expertNetProfitEGP = roundMoney(
          expEntry.expertNetProfitEGP + fin.expertNetProfitEGP,
        )
      }

      // Monthly trend (by booking createdAt or date)
      const createdDate = b.createdAt ? new Date(b.createdAt) : new Date()
      const ym = !Number.isNaN(createdDate.getTime())
        ? `${createdDate.getFullYear()}-${String(createdDate.getMonth() + 1).padStart(2, '0')}`
        : String(b.date || '').slice(0, 7) || 'Unknown'

      const existingMonth = monthlyMap.get(ym) || {
        month: ym,
        grossSalesEGP: 0,
        bokBokNetProfitEGP: 0,
        expertNetProfitEGP: 0,
        bookingsCount: 0,
      }
      existingMonth.bookingsCount++
      existingMonth.grossSalesEGP = roundMoney(
        existingMonth.grossSalesEGP + fin.retainedGrossSalesEGP,
      )
      existingMonth.bokBokNetProfitEGP = roundMoney(
        existingMonth.bokBokNetProfitEGP + fin.bokBokNetProfitEGP,
      )
      existingMonth.expertNetProfitEGP = roundMoney(
        existingMonth.expertNetProfitEGP + fin.expertNetProfitEGP,
      )
      monthlyMap.set(ym, existingMonth)
    }

    const effectiveTakeRatePercent =
      totalGrossSalesEGP > 0
        ? roundMoney((bokBokNetProfitEGP / totalGrossSalesEGP) * 100)
        : 0

    const byService = Array.from(serviceStatsMap.values()).sort(
      (a, b) => b.grossSalesEGP - a.grossSalesEGP || b.paidBookingsCount - a.paidBookingsCount,
    )

    const byExpert = Array.from(expertStatsMap.values()).sort(
      (a, b) => b.grossSalesEGP - a.grossSalesEGP || b.paidBookingsCount - a.paidBookingsCount,
    )

    const monthlyTrend = Array.from(monthlyMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-12)

    const activeExpert = targetExpertId ? expertMap.get(targetExpertId.toString()) : null

    return NextResponse.json(
      {
        success: true,
        role: isAdmin ? 'admin' : 'expert',
        range,
        expert: activeExpert
          ? {
              id: activeExpert._id.toString(),
              name: activeExpert.name,
              slug: activeExpert.slug,
            }
          : null,
        expertsFilterList: isAdmin
          ? experts.map((e) => ({
              id: e._id.toString(),
              name: e.name,
              slug: e.slug,
            }))
          : [],
        summary: {
          currency: 'EGP',
          totalGrossSalesEGP,
          bokBokNetProfitEGP,
          expertNetProfitEGP,
          effectiveTakeRatePercent,
          totalReferralSavedEGP,
          totalRefundedEGP,
          totalPendingPipelineEGP,
          paidBookingsCount,
          freeConfirmedCount,
          pendingBookingsCount,
          refundedBookingsCount,
        },
        sourceSplit,
        byService,
        ...(isAdmin ? { byExpert } : {}),
        monthlyTrend,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error: any) {
    console.error('[Analytics Earnings Error]:', error)
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to compute earnings analytics' },
      { status: 500 },
    )
  }
}
