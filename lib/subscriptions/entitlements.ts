/**
 * BokBok Subscription Entitlements — Pure TypeScript Engine
 *
 * Single source of truth for Hobby vs Pro business rules.
 * Zero Next.js / MongoDB runtime imports so this module can run in unit tests,
 * server routes, and client components.
 *
 * Business Rules:
 * 1. Hobby (Free forever): Egypt (`EG`) market only, EGP pricing only.
 * 2. Pro (EGP 399 / 30 days flat, no extra VAT): unlocks Egypt + all GCC + Global together.
 * 3. Canceled Pro users keep Pro access until `currentPeriodEnd`.
 * 4. Downgrading never deletes services, international markets, or booking history;
 *    restrictions are applied dynamically at read time.
 * 5. Commission rates (10% expert-referred / 20% BokBok-referred) remain independent of plan.
 */

import {
  ALL_MARKET_CODES,
  GCC_MARKET_CODES,
  getServiceMarkets,
  type MarketCode,
} from '../geo/markets'

export const PRO_PRICE_EGP = 399
export const BILLING_PERIOD_DAYS = 30
export const BILLING_PERIOD_MS = BILLING_PERIOD_DAYS * 24 * 60 * 60 * 1000
export const GRACE_PERIOD_DAYS = 3
export const GRACE_PERIOD_MS = GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000
export const MAX_RENEWAL_ATTEMPTS = 3
export const SUBSCRIPTION_ORDER_PREFIX = 'SUB-'

export type SubscriptionPlan = 'hobby' | 'pro'

export type SubscriptionStatus =
  | 'incomplete' // Checkout initiated, first payment not yet confirmed
  | 'active'     // Paid and auto-renewing every 30 days
  | 'canceled'   // cancelAtPeriodEnd = true; still entitled until currentPeriodEnd
  | 'past_due'   // Renewal charge failed; in 3-day grace/retry window
  | 'expired'    // Period ended (canceled or retries exhausted) -> Hobby

export type SubscriptionInvoiceKind = 'initial' | 'renewal' | 'card_update'
export type SubscriptionInvoiceStatus = 'pending' | 'paid' | 'failed'

export type SubscriptionLogEvent =
  | 'checkout_started'
  | 'activated'
  | 'renewed'
  | 'renewal_failed'
  | 'retry_succeeded'
  | 'card_updated'
  | 'card_deleted'
  | 'canceled'
  | 'resumed'
  | 'expired'
  | 'admin_override'

export type SubscriptionLogActor = 'expert' | 'cron' | 'webhook' | 'admin'

export interface SubscriptionPaymentMethodSummary {
  provider: 'kashier'
  maskedCard?: string
  brand?: string
  expiryMonth?: string
  expiryYear?: string
  savedAt?: Date | string
}

export interface SubscriptionLike {
  plan?: SubscriptionPlan | null
  status?: SubscriptionStatus | null
  priceEGP?: number | null
  currentPeriodStart?: Date | string | null
  currentPeriodEnd?: Date | string | null
  cancelAtPeriodEnd?: boolean | null
  canceledAt?: Date | string | null
  graceEndsAt?: Date | string | null
  failedAttempts?: number | null
  nextRetryAt?: Date | string | null
  paymentMethod?: {
    provider?: 'kashier'
    maskedCard?: string
    brand?: string
    expiryMonth?: string
    expiryYear?: string
    savedAt?: Date | string
  } | null
}

export interface ClientSubscriptionSummary {
  plan: SubscriptionPlan
  effectivePlan: SubscriptionPlan
  hasProAccess: boolean
  status: SubscriptionStatus | 'none'
  priceEGP: number
  currentPeriodStart: string | null
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  canceledAt: string | null
  graceEndsAt: string | null
  failedAttempts: number
  nextRetryAt: string | null
  daysRemaining: number
  canCancel: boolean
  canResume: boolean
  paymentMethod: SubscriptionPaymentMethodSummary | null
}

function toTimestamp(val: Date | string | null | undefined): number | null {
  if (!val) return null
  const ms = val instanceof Date ? val.getTime() : new Date(val).getTime()
  return Number.isFinite(ms) ? ms : null
}

/**
 * Returns true if the subscription currently grants Pro entitlements.
 *
 * - `active` or `canceled`: entitled while `currentPeriodEnd > now`
 *   (canceled experts keep full Pro access until their paid period ends).
 * - `past_due`: entitled during the grace window (`graceEndsAt ?? currentPeriodEnd > now`).
 * - `incomplete`, `expired`, or null/undefined: false (Hobby).
 */
export function hasProAccess(
  sub: SubscriptionLike | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!sub || !sub.status) return false

  const nowMs = now.getTime()
  const periodEndMs = toTimestamp(sub.currentPeriodEnd)

  if (sub.status === 'active' || sub.status === 'canceled') {
    return periodEndMs !== null && periodEndMs > nowMs
  }

  if (sub.status === 'past_due') {
    const graceEndMs = toTimestamp(sub.graceEndsAt) ?? periodEndMs
    return graceEndMs !== null && graceEndMs > nowMs
  }

  return false
}

/**
 * Effective plan based on real-time entitlement check.
 */
export function getEffectivePlan(
  sub: SubscriptionLike | null | undefined,
  now: Date = new Date(),
): SubscriptionPlan {
  return hasProAccess(sub, now) ? 'pro' : 'hobby'
}

/**
 * Markets an expert is allowed to sell in based on their subscription.
 * Pro unlocks GCC + Global together alongside Egypt.
 * Hobby is Egypt (`EG`) only.
 */
export function getAllowedMarkets(
  sub: SubscriptionLike | null | undefined,
  now: Date = new Date(),
): MarketCode[] {
  return hasProAccess(sub, now) ? [...ALL_MARKET_CODES] : ['EG']
}

/**
 * Returns true if the expert is entitled to be visible and accept bookings in `market`.
 */
export function canExpertSellInMarket(
  sub: SubscriptionLike | null | undefined,
  market: MarketCode,
  now: Date = new Date(),
): boolean {
  if (market === 'EG') return true
  return hasProAccess(sub, now)
}

/**
 * Computes the effective markets for a service by intersecting the service's
 * configured `availableMarkets` with the expert's subscription-allowed markets.
 *
 * Never mutates the underlying service document so downgrading preserves all
 * international markets and multi-currency prices in MongoDB.
 */
export function getEffectiveServiceMarkets(
  service: { availableMarkets?: MarketCode[] } | null | undefined,
  sub: SubscriptionLike | null | undefined,
  now: Date = new Date(),
): MarketCode[] {
  const configured = getServiceMarkets(service)
  if (hasProAccess(sub, now)) {
    return configured
  }
  return configured.filter((m) => m === 'EG')
}

/**
 * Returns true if a service is both configured for `market` AND the expert's
 * subscription permits selling in `market`.
 */
export function isServiceAvailableInMarketForExpert(
  service: { availableMarkets?: MarketCode[] } | null | undefined,
  sub: SubscriptionLike | null | undefined,
  market: MarketCode,
  now: Date = new Date(),
): boolean {
  return getEffectiveServiceMarkets(service, sub, now).includes(market)
}

/**
 * Returns true if the provided market list contains any non-Egypt (Pro-only) markets.
 */
export function hasInternationalMarkets(markets?: MarketCode[] | null): boolean {
  if (!Array.isArray(markets)) return false
  return markets.some((m) => m !== 'EG')
}

export function isInternationalMarket(market: MarketCode): boolean {
  return market === 'GLOBAL' || GCC_MARKET_CODES.includes(market)
}

/**
 * Calculates the next billing period end date (fixed 30-day cycle).
 */
export function nextPeriodEnd(from: Date): Date {
  return new Date(from.getTime() + BILLING_PERIOD_MS)
}

/**
 * Calculates the grace window end date after a failed renewal.
 */
export function computeGraceEndsAt(periodEnd: Date): Date {
  return new Date(periodEnd.getTime() + GRACE_PERIOD_MS)
}

/**
 * Builds a deterministic or unique Kashier order reference for subscriptions.
 * Always prefixed with `SUB-` so the shared Kashier webhook can route cleanly.
 */
export function buildSubscriptionOrderRef(
  expertId: string,
  kind: SubscriptionInvoiceKind,
  date: Date = new Date(),
  suffix?: string,
): string {
  const cleanId = String(expertId || 'exp')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(-8)
    .toUpperCase()
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  const tag = kind === 'initial' ? 'INIT' : kind === 'card_update' ? 'CARD' : 'REN'
  const tail = suffix || Math.random().toString(36).slice(2, 6).toUpperCase()
  return `${SUBSCRIPTION_ORDER_PREFIX}${tag}-${cleanId}-${y}${m}${d}-${tail}`
}

export function isSubscriptionOrderRef(orderRef?: string | null): boolean {
  if (!orderRef || typeof orderRef !== 'string') return false
  return orderRef.trim().toUpperCase().startsWith(SUBSCRIPTION_ORDER_PREFIX)
}

/**
 * Builds a safe, client-facing summary of a subscription (strips sensitive token fields).
 */
export function summarizeSubscriptionForClient(
  sub: SubscriptionLike | null | undefined,
  now: Date = new Date(),
): ClientSubscriptionSummary {
  const entitled = hasProAccess(sub, now)
  const effectivePlan: SubscriptionPlan = entitled ? 'pro' : 'hobby'
  const status = sub?.status ?? 'none'
  const periodEndMs = toTimestamp(sub?.currentPeriodEnd)
  const periodStartMs = toTimestamp(sub?.currentPeriodStart)
  const canceledAtMs = toTimestamp(sub?.canceledAt)
  const graceEndsAtMs = toTimestamp(sub?.graceEndsAt)
  const nextRetryAtMs = toTimestamp(sub?.nextRetryAt)

  const daysRemaining =
    entitled && periodEndMs !== null
      ? Math.max(0, Math.ceil((periodEndMs - now.getTime()) / (24 * 60 * 60 * 1000)))
      : 0

  const canCancel = status === 'active' && !sub?.cancelAtPeriodEnd && entitled
  const canResume =
    status === 'canceled' &&
    Boolean(sub?.cancelAtPeriodEnd) &&
    periodEndMs !== null &&
    periodEndMs > now.getTime()

  const pm = sub?.paymentMethod
  const paymentMethod: SubscriptionPaymentMethodSummary | null = pm?.maskedCard
    ? {
        provider: 'kashier',
        maskedCard: pm.maskedCard,
        brand: pm.brand,
        expiryMonth: pm.expiryMonth,
        expiryYear: pm.expiryYear,
        savedAt: pm.savedAt ? new Date(pm.savedAt).toISOString() : undefined,
      }
    : null

  return {
    plan: sub?.plan ?? 'hobby',
    effectivePlan,
    hasProAccess: entitled,
    status,
    priceEGP: typeof sub?.priceEGP === 'number' && sub.priceEGP > 0 ? sub.priceEGP : PRO_PRICE_EGP,
    currentPeriodStart: periodStartMs !== null ? new Date(periodStartMs).toISOString() : null,
    currentPeriodEnd: periodEndMs !== null ? new Date(periodEndMs).toISOString() : null,
    cancelAtPeriodEnd: Boolean(sub?.cancelAtPeriodEnd),
    canceledAt: canceledAtMs !== null ? new Date(canceledAtMs).toISOString() : null,
    graceEndsAt: graceEndsAtMs !== null ? new Date(graceEndsAtMs).toISOString() : null,
    failedAttempts: Number(sub?.failedAttempts || 0),
    nextRetryAt: nextRetryAtMs !== null ? new Date(nextRetryAtMs).toISOString() : null,
    daysRemaining,
    canCancel,
    canResume,
    paymentMethod,
  }
}
