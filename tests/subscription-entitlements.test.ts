import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PRO_PRICE_EGP,
  BILLING_PERIOD_DAYS,
  hasProAccess,
  getEffectivePlan,
  getAllowedMarkets,
  canExpertSellInMarket,
  getEffectiveServiceMarkets,
  isServiceAvailableInMarketForExpert,
  nextPeriodEnd,
  buildSubscriptionOrderRef,
  isSubscriptionOrderRef,
  summarizeSubscriptionForClient,
} from '../lib/subscriptions/entitlements'
import { encryptCardToken, decryptCardToken } from '../lib/subscriptions/crypto'
import {
  DEFAULT_EXPERT_REFERRAL_PERCENT,
  DEFAULT_PLATFORM_PERCENT,
  createBookingCommissionSnapshot,
} from '../lib/services/commission'
import { ALL_MARKET_CODES, GCC_MARKET_CODES } from '../lib/geo/markets'

const NOW = new Date('2026-12-01T12:00:00.000Z')
const FUTURE = new Date('2026-12-15T12:00:00.000Z')
const PAST = new Date('2026-11-30T12:00:00.000Z')

test('Pricing & cycle constants match business rules (EGP 399 flat, 30 days)', () => {
  assert.equal(PRO_PRICE_EGP, 399)
  assert.equal(BILLING_PERIOD_DAYS, 30)
  const end = nextPeriodEnd(NOW)
  assert.equal(end.getTime() - NOW.getTime(), 30 * 24 * 60 * 60 * 1000)
})

test('Hobby (no subscription, incomplete, or expired) is EG-only', () => {
  assert.equal(hasProAccess(null, NOW), false)
  assert.equal(hasProAccess(undefined, NOW), false)
  assert.equal(hasProAccess({ status: 'incomplete', currentPeriodEnd: FUTURE }, NOW), false)
  assert.equal(hasProAccess({ status: 'expired', currentPeriodEnd: FUTURE }, NOW), false)

  assert.equal(getEffectivePlan(null, NOW), 'hobby')
  assert.deepEqual(getAllowedMarkets(null, NOW), ['EG'])
  assert.equal(canExpertSellInMarket(null, 'EG', NOW), true)
  for (const m of [...GCC_MARKET_CODES, 'GLOBAL' as const]) {
    assert.equal(canExpertSellInMarket(null, m, NOW), false)
  }
})

test('Active Pro unlocks Egypt + all GCC + Global together', () => {
  const activeSub = { status: 'active' as const, plan: 'pro' as const, currentPeriodEnd: FUTURE }
  assert.equal(hasProAccess(activeSub, NOW), true)
  assert.equal(getEffectivePlan(activeSub, NOW), 'pro')
  assert.deepEqual(getAllowedMarkets(activeSub, NOW), ALL_MARKET_CODES)
  for (const m of ALL_MARKET_CODES) {
    assert.equal(canExpertSellInMarket(activeSub, m, NOW), true)
  }
})

test('Canceled Pro user keeps full Pro access until exact currentPeriodEnd, then drops to Hobby', () => {
  const canceledSub = {
    status: 'canceled' as const,
    plan: 'pro' as const,
    cancelAtPeriodEnd: true,
    currentPeriodEnd: FUTURE,
  }

  // 1ms before expiry -> still Pro
  assert.equal(hasProAccess(canceledSub, new Date(FUTURE.getTime() - 1)), true)
  assert.equal(canExpertSellInMarket(canceledSub, 'SA', new Date(FUTURE.getTime() - 1)), true)
  assert.equal(canExpertSellInMarket(canceledSub, 'GLOBAL', new Date(FUTURE.getTime() - 1)), true)

  // Exactly at expiry -> Hobby
  assert.equal(hasProAccess(canceledSub, FUTURE), false)
  assert.equal(getEffectivePlan(canceledSub, FUTURE), 'hobby')
  assert.equal(canExpertSellInMarket(canceledSub, 'SA', FUTURE), false)
  assert.equal(canExpertSellInMarket(canceledSub, 'GLOBAL', FUTURE), false)
  assert.equal(canExpertSellInMarket(canceledSub, 'EG', FUTURE), true)
})

test('Past-due Pro user keeps access during grace window and drops after graceEndsAt', () => {
  const graceEnd = new Date('2026-12-04T12:00:00.000Z')
  const pastDueSub = {
    status: 'past_due' as const,
    plan: 'pro' as const,
    currentPeriodEnd: PAST,
    graceEndsAt: graceEnd,
  }

  assert.equal(hasProAccess(pastDueSub, NOW), true)
  assert.equal(hasProAccess(pastDueSub, graceEnd), false)
})

test('Downgrading restricts read-time visibility without mutating or deleting service markets', () => {
  const service = {
    availableMarkets: ['EG', 'SA', 'AE', 'GLOBAL'] as Array<'EG' | 'SA' | 'AE' | 'GLOBAL'>,
  }
  const activeSub = { status: 'active' as const, currentPeriodEnd: FUTURE }
  const expiredSub = { status: 'expired' as const, currentPeriodEnd: PAST }

  // While Pro: all configured markets are visible
  assert.deepEqual(getEffectiveServiceMarkets(service, activeSub, NOW), ['EG', 'SA', 'AE', 'GLOBAL'])
  assert.equal(isServiceAvailableInMarketForExpert(service, activeSub, 'SA', NOW), true)

  // After downgrade to Hobby: restricted to EG at read time
  assert.deepEqual(getEffectiveServiceMarkets(service, expiredSub, NOW), ['EG'])
  assert.equal(isServiceAvailableInMarketForExpert(service, expiredSub, 'SA', NOW), false)
  assert.equal(isServiceAvailableInMarketForExpert(service, expiredSub, 'GLOBAL', NOW), false)
  assert.equal(isServiceAvailableInMarketForExpert(service, expiredSub, 'EG', NOW), true)

  // Underlying service data was NEVER mutated
  assert.deepEqual(service.availableMarkets, ['EG', 'SA', 'AE', 'GLOBAL'])

  // Re-subscribing immediately restores international visibility
  assert.deepEqual(getEffectiveServiceMarkets(service, activeSub, NOW), ['EG', 'SA', 'AE', 'GLOBAL'])
})

test('Commission rates remain 10% expert-referred and 20% BokBok-referred regardless of subscription', () => {
  assert.equal(DEFAULT_EXPERT_REFERRAL_PERCENT, 10)
  assert.equal(DEFAULT_PLATFORM_PERCENT, 20)

  const expertReferred = createBookingCommissionSnapshot({
    acquisitionSource: 'expert_referral',
    grossAmount: 1000,
    currency: 'EGP',
    grossAmountEGP: 1000,
  })
  assert.equal(expertReferred.appliedPercent, 10)
  assert.equal(expertReferred.platformFeeAmountEGP, 100)
  assert.equal(expertReferred.expertNetAmountEGP, 900)

  const platformReferred = createBookingCommissionSnapshot({
    acquisitionSource: 'platform',
    grossAmount: 1000,
    currency: 'EGP',
    grossAmountEGP: 1000,
  })
  assert.equal(platformReferred.appliedPercent, 20)
  assert.equal(platformReferred.platformFeeAmountEGP, 200)
  assert.equal(platformReferred.expertNetAmountEGP, 800)
})

test('Order references are prefixed with SUB- and client summary never leaks cardToken', () => {
  const ref = buildSubscriptionOrderRef('65a1b2c3d4e5f67890123456', 'initial', NOW, 'ABCD')
  assert.equal(isSubscriptionOrderRef(ref), true)
  assert.equal(isSubscriptionOrderRef('BK-12345'), false)

  const summary = summarizeSubscriptionForClient(
    {
      plan: 'pro',
      status: 'active',
      priceEGP: 399,
      currentPeriodStart: NOW,
      currentPeriodEnd: FUTURE,
      cancelAtPeriodEnd: false,
      paymentMethod: {
        provider: 'kashier',
        maskedCard: '**** 4242',
        brand: 'Visa',
        // @ts-expect-error verifying extra field is stripped
        cardToken: 'v1:secret:encrypted:token',
      },
    },
    NOW,
  )

  assert.equal(summary.hasProAccess, true)
  assert.equal(summary.canCancel, true)
  assert.equal(summary.canResume, false)
  assert.equal(summary.paymentMethod?.maskedCard, '**** 4242')
  assert.equal('cardToken' in (summary.paymentMethod || {}), false)
})

test('Card token AES-256-GCM encryption roundtrips and rejects tampering', () => {
  const secret = 'test-subscription-secret-key-32-chars'
  const token = '9d8332cb-6195-40ea-aed0-123456789abc'
  const encrypted = encryptCardToken(token, secret)

  assert.notEqual(encrypted, token)
  assert.equal(encrypted.startsWith('v1:'), true)
  assert.equal(decryptCardToken(encrypted, secret), token)

  // Tampered ciphertext throws
  assert.throws(() => decryptCardToken(encrypted.slice(0, -2) + 'XX', secret))
  // Wrong key throws
  assert.throws(() => decryptCardToken(encrypted, 'different-key'))
})
