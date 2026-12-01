import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_EXPERT_REFERRAL_PERCENT,
  DEFAULT_PLATFORM_PERCENT,
  ATTRIBUTION_WINDOW_MS,
  normalizeCommissionRates,
  parseAttributionCookie,
  serializeAttributionCookie,
  recordAttributionTouch,
  resolveBookingAttribution,
  createBookingCommissionSnapshot,
  computeRealizedBookingFinancials,
  readAttributionMapFromCookieHeader,
  buildExpertReferralUrl,
} from '../lib/services/commission'

test('Commission Rates: defaults to 10% expert referral and 20% platform marketplace', () => {
  assert.equal(DEFAULT_EXPERT_REFERRAL_PERCENT, 10)
  assert.equal(DEFAULT_PLATFORM_PERCENT, 20)

  const def = normalizeCommissionRates(null)
  assert.deepEqual(def, { expertReferralPercent: 10, platformPercent: 20 })

  const custom = normalizeCommissionRates({ expertReferralPercent: 5, platformPercent: 18.5 })
  assert.equal(custom.expertReferralPercent, 5)
  assert.equal(custom.platformPercent, 18.5)

  // Clamping boundaries
  const clamped = normalizeCommissionRates({ expertReferralPercent: -10, platformPercent: 150 })
  assert.equal(clamped.expertReferralPercent, 0)
  assert.equal(clamped.platformPercent, 100)
})

test('Attribution Window: 30-day expert referral cookie & multi-expert isolation', () => {
  const day0 = 1_700_000_000_000

  // Expert A referral click at day 0
  const touchA = recordAttributionTouch({}, ['layla-hassan', '6708a01'], 'e', day0)
  assert.equal(touchA.changed, true)

  // Expert B organic marketplace discovery at day 2
  const day2 = day0 + 2 * 24 * 60 * 60 * 1000
  const touchB = recordAttributionTouch(touchA.map, ['ahmed-ali'], 'p', day2)
  assert.equal(touchB.changed, true)

  // Serialize & parse via Cookie header at day 15 (within 30 days)
  const day15 = day0 + 15 * 24 * 60 * 60 * 1000
  const rawCookie = serializeAttributionCookie(touchB.map, day2)
  const parsed15 = readAttributionMapFromCookieHeader(`foo=bar; bok_refs=${encodeURIComponent(rawCookie)}; lang=en`, day15)

  const resLayla15 = resolveBookingAttribution({
    cookieMap: parsed15,
    expertSlug: 'layla-hassan',
    expertId: '6708a01',
    nowMs: day15,
  })
  assert.equal(resLayla15.acquisitionSource, 'expert_referral')
  assert.equal(resLayla15.referralCode, 'layla-hassan')

  const resAhmed15 = resolveBookingAttribution({
    cookieMap: parsed15,
    expertSlug: 'ahmed-ali',
    nowMs: day15,
  })
  assert.equal(resAhmed15.acquisitionSource, 'platform')

  // At day 31 (expired for Layla), falls back to platform!
  const day31 = day0 + ATTRIBUTION_WINDOW_MS + 1000
  const parsed31 = parseAttributionCookie(rawCookie, day31)
  const resLayla31 = resolveBookingAttribution({
    cookieMap: parsed31,
    expertSlug: 'layla-hassan',
    nowMs: day31,
  })
  assert.equal(resLayla31.acquisitionSource, 'platform')
})

test('Attribution Anti-Gaming: first-touch organic visit blocks late ?ref= re-tagging', () => {
  const t0 = 1_700_000_000_000

  // 1. Client discovers expert organically on Bok Bok first
  const firstOrganic = recordAttributionTouch({}, ['omar-tech'], 'p', t0)
  assert.equal(firstOrganic.map['omar-tech'].src, 'p')

  // 2. Expert sends client ?ref=omar-tech 1 hour later -> stays 'p' (platform)
  const lateRef = recordAttributionTouch(firstOrganic.map, ['omar-tech'], 'e', t0 + 3600_000)
  assert.equal(lateRef.changed, false)
  assert.equal(lateRef.map['omar-tech'].src, 'p')

  // 3. Conversely, if client arrived via ?ref=sara-design first, browsing organically later keeps 'e'!
  const firstRef = recordAttributionTouch({}, ['sara-design'], 'e', t0)
  const laterBrowse = recordAttributionTouch(firstRef.map, ['sara-design'], 'p', t0 + 7200_000)
  assert.equal(laterBrowse.changed, false)
  assert.equal(laterBrowse.map['sara-design'].src, 'e')
})

test('Immutable Booking Commission Snapshot & Referral Savings', () => {
  // 1. Expert referral with default 10% / 20% on 1,000 EGP
  const snapRef = createBookingCommissionSnapshot({
    serviceRates: null,
    acquisitionSource: 'expert_referral',
    grossAmount: 1000,
    currency: 'EGP',
    referralCode: 'layla-hassan',
  })
  assert.equal(snapRef.appliedPercent, 10)
  assert.equal(snapRef.platformFeeAmount, 100)
  assert.equal(snapRef.expertNetAmount, 900)
  assert.equal(snapRef.referralSavedEGP, 100) // Saved 10% (20% - 10%) of 1000 EGP!

  // 2. Marketplace booking with default 10% / 20% on 1,000 EGP
  const snapMkt = createBookingCommissionSnapshot({
    serviceRates: null,
    acquisitionSource: 'platform',
    grossAmount: 1000,
    currency: 'EGP',
  })
  assert.equal(snapMkt.appliedPercent, 20)
  assert.equal(snapMkt.platformFeeAmount, 200)
  assert.equal(snapMkt.expertNetAmount, 800)
  assert.equal(snapMkt.referralSavedEGP, 0)

  // 3. Admin customized service rates (5% referral / 15% marketplace) in USD converted to EGP
  const snapCustom = createBookingCommissionSnapshot({
    serviceRates: { expertReferralPercent: 5, platformPercent: 15 },
    acquisitionSource: 'expert_referral',
    grossAmount: 100,
    currency: 'USD',
    grossAmountEGP: 5000,
  })
  assert.equal(snapCustom.appliedPercent, 5)
  assert.equal(snapCustom.platformFeeAmount, 5)
  assert.equal(snapCustom.expertNetAmount, 95)
  assert.equal(snapCustom.platformFeeAmountEGP, 250)
  assert.equal(snapCustom.expertNetAmountEGP, 4750)
  assert.equal(snapCustom.referralSavedEGP, 500) // 15% (750) - 5% (250) = 500 EGP saved!
})

test('Analytics Financials: handles full, partial (50%), and unverified bookings accurately', () => {
  const mktCommission = createBookingCommissionSnapshot({
    serviceRates: { expertReferralPercent: 0, platformPercent: 10 },
    acquisitionSource: 'platform',
    grossAmount: 1000,
    currency: 'EGP',
  })

  // 1. Confirmed paid booking -> 1000 gross, 100 Bok Bok net profit, 900 expert net profit
  const confirmedFin = computeRealizedBookingFinancials({
    booking: {
      status: 'confirmed',
      paymentStatus: 'verified',
      amount: 1000,
      currency: 'EGP',
      commission: mktCommission,
    },
  })
  assert.equal(confirmedFin.isRealizedPaid, true)
  assert.equal(confirmedFin.retainedGrossSalesEGP, 1000)
  assert.equal(confirmedFin.bokBokNetProfitEGP, 100)
  assert.equal(confirmedFin.expertNetProfitEGP, 900)

  // 2. Cancelled with 50% partial refund -> 500 retained sales, 50 Bok Bok net, 450 expert net
  const partialRefundFin = computeRealizedBookingFinancials({
    booking: {
      status: 'cancelled',
      paymentStatus: 'verified',
      amount: 1000,
      currency: 'EGP',
      commission: mktCommission,
      cancellation: { refundPercentage: 50, refundAmount: 500 },
    },
  })
  assert.equal(partialRefundFin.isRealizedPaid, true)
  assert.equal(partialRefundFin.refundedAmountEGP, 500)
  assert.equal(partialRefundFin.retainedGrossSalesEGP, 500)
  assert.equal(partialRefundFin.bokBokNetProfitEGP, 50)
  assert.equal(partialRefundFin.expertNetProfitEGP, 450)

  // 3. Cancelled with 100% full refund -> 0 realized sales, 0 net profit
  const fullRefundFin = computeRealizedBookingFinancials({
    booking: {
      status: 'cancelled',
      paymentStatus: 'verified',
      amount: 1000,
      currency: 'EGP',
      commission: mktCommission,
      cancellation: { refundPercentage: 100, refundAmount: 1000 },
    },
  })
  assert.equal(fullRefundFin.isRealizedPaid, false)
  assert.equal(fullRefundFin.refundedAmountEGP, 1000)
  assert.equal(fullRefundFin.bokBokNetProfitEGP, 0)
  assert.equal(fullRefundFin.expertNetProfitEGP, 0)

  // 4. Share URL helper
  assert.equal(
    buildExpertReferralUrl({
      origin: 'https://bokbok.io/',
      path: '/services/product-strategy',
      expertSlugOrId: 'Layla-Hassan',
    }),
    'https://bokbok.io/services/product-strategy?ref=layla-hassan',
  )
})

test('External / Off-Platform Session: 0% Bok Bok profit, 100% Expert analytics net profit', () => {
  const externalFin = computeRealizedBookingFinancials({
    booking: {
      status: 'confirmed',
      paymentStatus: 'verified',
      paymentMethod: 'external',
      isExternalBooking: true,
      externalSource: 'whatsapp',
      amount: 1200,
      currency: 'EGP',
    },
    fallbackServiceRates: { expertReferralPercent: 5, platformPercent: 15 },
  })

  assert.equal(externalFin.isRealizedPaid, true)
  assert.equal(externalFin.isExternalBooking, true)
  assert.equal(externalFin.appliedPercent, 0)
  assert.equal(externalFin.retainedGrossSalesEGP, 1200)
  assert.equal(externalFin.bokBokNetProfitEGP, 0, 'Bok Bok profit must be strictly 0 for external sessions')
  assert.equal(externalFin.expertNetProfitEGP, 1200, 'Expert keeps 100% of external session revenue')
  assert.equal(externalFin.referralSavedEGP, 0)
})
