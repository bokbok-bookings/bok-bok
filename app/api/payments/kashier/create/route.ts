import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import {
  getCanonicalExpertId,
  getCanonicalExpertObjectId,
  getExpertSlotsForDate,
  createExpertBooking,
} from '@/lib/availability-server'
import {
  toObjectId,
  getServicesCollection,
  getExpertsCollection,
  getBookingsCollection,
  getPaymentProcessesCollection,
} from '@/lib/db'
import { getSession } from '@/lib/auth/session'
import { isExpertPubliclyActive } from '@/lib/experts/visibility'
import { isAllowedMvpCategory, isAllowedMvpSubcategory } from '@/lib/data/categories'
import { computeSessionBounds } from '@/lib/email/scheduler'
import { createBookingRefundPolicySnapshot } from '@/lib/services/refund-policies'
import {
  readAttributionMapFromCookieHeader,
  resolveBookingAttribution,
  createBookingCommissionSnapshot,
} from '@/lib/services/commission'
import { getServerGeo } from '@/lib/geo/server'
import {
  isServiceAvailableInMarket,
  getServicePriceForMarket,
  type MarketCode,
} from '@/lib/geo/markets'
import { getExpertSubscription } from '@/lib/subscriptions/server'
import { isServiceAvailableInMarketForExpert } from '@/lib/subscriptions/entitlements'
import { createPaymentSession, convertToEGP } from '@/lib/kashier'

export const dynamic = 'force-dynamic'

/**
 * POST /api/payments/kashier/create
 *
 * Initiates an online card / wallet payment session with Kashier:
 * 1. Validates expert, service, taxonomy, and market availability.
 * 2. Locks authoritative market price and converts non-EGP currencies to EGP via Kashier exchange rate API.
 * 3. Verifies time slot (for 1-on-1) or atomically reserves seat (for Workshop/Webinar).
 * 4. Creates pending booking (`status: 'awaiting_payment'`, `paymentMethod: 'kashier'`) and payment process.
 * 5. Calls Kashier V3 Hosted Checkout (`POST /v3/payment/sessions`) with failureRedirect: true.
 * 6. Returns `sessionUrl` for client redirect.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json()
    const rawExpertId = body.expertId || body.expertSlug
    const {
      date,
      time,
      clientName,
      clientEmail,
      clientPhone,
      expertSlug,
      serviceId,
      intakeAnswers,
      locale = 'en',
    } = body

    if (!rawExpertId || !clientName?.trim()) {
      return NextResponse.json(
        { success: false, error: 'expertId and clientName are required' },
        { status: 400 },
      )
    }

    const session = await getSession()
    const clientObjId =
      session?.userId && ObjectId.isValid(session.userId)
        ? new ObjectId(session.userId)
        : undefined
    const normalizedClientEmail = (clientEmail || session?.email || '').trim().toLowerCase()

    const expertId = await getCanonicalExpertId(rawExpertId)
    const expertObjId = await getCanonicalExpertObjectId(rawExpertId)

    const servicesCol = await getServicesCollection()
    const expertsCol = await getExpertsCollection()
    const expertDoc = await expertsCol.findOne({ _id: expertObjId })

    if (!expertDoc || !isExpertPubliclyActive(expertDoc)) {
      return NextResponse.json(
        {
          success: false,
          error: 'This expert is currently unavailable and cannot accept new bookings.',
        },
        { status: 403 },
      )
    }

    if (!serviceId || serviceId === 'default') {
      return NextResponse.json(
        { success: false, error: 'A valid service must be selected for online payment' },
        { status: 400 },
      )
    }

    let serviceDoc = null
    try {
      serviceDoc = await servicesCol.findOne({
        _id: toObjectId(serviceId),
        expertId: expertObjId,
      })
    } catch {
      // ignore
    }

    if (!serviceDoc) {
      return NextResponse.json(
        { success: false, error: 'Requested service was not found' },
        { status: 404 },
      )
    }

    // Taxonomy & Compliance checks
    const isValidMvpOffer =
      serviceDoc.isActive === true &&
      serviceDoc.approvalStatus === 'approved' &&
      serviceDoc.serviceKind !== 'GENERAL_SERVICE' &&
      isAllowedMvpCategory(serviceDoc.categorySlug) &&
      isAllowedMvpSubcategory(serviceDoc.categorySlug, serviceDoc.subcategorySlug) &&
      !(
        serviceDoc.requiresLicensingReview &&
        serviceDoc.licensingReviewStatus !== 'licensing_approved'
      )

    if (!isValidMvpOffer) {
      return NextResponse.json(
        {
          success: false,
          error:
            'This offer is inactive, outside the approved taxonomy, or pending review and cannot accept bookings.',
        },
        { status: 400 },
      )
    }

    // Market and Pricing resolution (enforces expert subscription entitlement)
    const [geo, expertSub] = await Promise.all([
      getServerGeo(request),
      getExpertSubscription(serviceDoc.expertId),
    ])
    const requestedMarket: MarketCode = (body.market as MarketCode) || geo.market

    if (!isServiceAvailableInMarketForExpert(serviceDoc, expertSub, requestedMarket)) {
      return NextResponse.json(
        {
          success: false,
          error: 'This service is not available in your country/market.',
        },
        { status: 400 },
      )
    }

    const marketPrice = getServicePriceForMarket(serviceDoc, requestedMarket)
    const originalAmount = marketPrice ? marketPrice.amount : (serviceDoc.pricing?.prices?.EGP || 500)
    const originalCurrency = marketPrice ? marketPrice.currency : 'EGP'

    if (originalAmount <= 0) {
      return NextResponse.json(
        { success: false, error: 'Free services do not require Kashier payment' },
        { status: 400 },
      )
    }

    // Convert to EGP via Kashier live exchange rate API
    const { egpAmount: chargeAmountEGP, rate: exchangeRate } = await convertToEGP(
      originalAmount,
      originalCurrency,
    )

    const verifiedDuration = serviceDoc.durationMinutes || 45
    const verifiedBreak = serviceDoc.breakAfterMinutes || 0
    const verifiedServiceTitle = serviceDoc.title
    const reference = `BK-${Math.floor(1000 + Math.random() * 9000)}`
    const rescheduleToken = crypto.randomBytes(24).toString('hex')
    const refundPolicySnapshot = createBookingRefundPolicySnapshot(serviceDoc.refundPolicy)
    const attributionMap = readAttributionMapFromCookieHeader(request.headers.get('cookie'))
    const attribution = resolveBookingAttribution({
      cookieMap: attributionMap,
      expertSlug: expertSlug || expertDoc.slug,
      expertId: expertId,
    })
    const commissionSnapshot = createBookingCommissionSnapshot({
      serviceRates: serviceDoc.commissionRates,
      acquisitionSource: attribution.acquisitionSource,
      grossAmount: originalAmount,
      currency: originalCurrency,
      grossAmountEGP: chargeAmountEGP,
      referralCode: attribution.referralCode,
      attributedAt: attribution.attributedAt,
    })

    // Handle Workshops & Webinars vs 1-on-1 Consultations
    if (serviceDoc.bookingType === 'WORKSHOP' || serviceDoc.bookingType === 'WEBINAR') {
      const eventMeta = serviceDoc.event
      const eventStatus = eventMeta?.eventStatus || 'open'
      const eventDate = eventMeta?.date || date
      const eventTime = eventMeta?.startTime || '18:00'
      const capacity = eventMeta?.capacity || 20
      const finalDuration = serviceDoc.durationMinutes || 60
      const eventTimezone = eventMeta?.timezone || 'Africa/Cairo'

      if (eventStatus === 'closed') {
        return NextResponse.json(
          { success: false, error: 'Registration for this event is closed.' },
          { status: 400 },
        )
      }

      const bounds = computeSessionBounds(eventDate, eventTime, finalDuration, eventTimezone)
      if (eventStatus !== 'coming_soon' && bounds.sessionStartAt.getTime() < Date.now()) {
        return NextResponse.json(
          { success: false, error: 'This event has already started or ended.' },
          { status: 400 },
        )
      }

      // Atomically reserve a seat
      const seatUpdate = await servicesCol.updateOne(
        {
          _id: serviceDoc._id,
          'event.registeredCount': { $lt: capacity },
        },
        { $inc: { 'event.registeredCount': 1 } },
      )

      if (seatUpdate.matchedCount === 0) {
        return NextResponse.json(
          { success: false, error: 'This event is now fully booked.' },
          { status: 409 },
        )
      }

      const bookingsCol = await getBookingsCollection()
      const newBooking = {
        reference,
        expertId: expertObjId,
        expertSlug: expertSlug || expertDoc.slug,
        serviceId: serviceDoc._id,
        serviceTitle: verifiedServiceTitle,
        bookingType: serviceDoc.bookingType,
        registrationType: 'seat' as const,
        refundPolicy: refundPolicySnapshot,
        acquisitionSource: attribution.acquisitionSource,
        commission: commissionSnapshot,
        date: eventDate,
        time: eventTime,
        ...(clientObjId ? { clientId: clientObjId } : {}),
        clientName: clientName.trim(),
        clientEmail: normalizedClientEmail,
        clientPhone: (clientPhone || '').trim(),
        durationMinutes: finalDuration,
        amount: originalAmount,
        currency: originalCurrency,
        originalAmount,
        originalCurrency,
        chargedAmountEGP: chargeAmountEGP,
        exchangeRate,
        deliveryMode: serviceDoc.deliveryMode || 'ONLINE',
        location: serviceDoc.deliveryMode === 'IN_PERSON' ? serviceDoc.location : undefined,
        timezone: eventTimezone,
        sessionStartAt: bounds.sessionStartAt,
        sessionEndAt: bounds.sessionEndAt,
        rescheduleToken,
        rescheduleDeadlineHours: expertDoc.rescheduleDeadlineHours || 24,
        attendanceStatus: 'pending' as const,
        googleMeetLink: serviceDoc.deliveryMode !== 'IN_PERSON' ? eventMeta?.joinUrl : undefined,
        paymentMethod: 'kashier' as const,
        paymentStatus: 'awaiting_payment' as const,
        status: 'awaiting_payment' as const,
        ...(Array.isArray(intakeAnswers) ? { intakeAnswers } : {}),
        createdAt: new Date(),
        updatedAt: new Date(),
      }

      const insertResult = await bookingsCol.insertOne(newBooking as any)

      // Create PaymentProcess record
      const paymentProcessesCol = await getPaymentProcessesCollection()
      await paymentProcessesCol.insertOne({
        bookingId: insertResult.insertedId.toString(),
        bookingReference: reference,
        method: 'kashier',
        amount: originalAmount,
        currency: originalCurrency,
        originalAmount,
        originalCurrency,
        exchangeRate,
        chargedAmountEGP: chargeAmountEGP,
        acquisitionSource: attribution.acquisitionSource,
        commissionPercent: commissionSnapshot.appliedPercent,
        platformFeeAmount: commissionSnapshot.platformFeeAmountEGP,
        expertNetAmount: commissionSnapshot.expertNetAmountEGP,
        status: 'awaiting_payment',
        createdAt: new Date(),
      })

      // Build merchant redirect & server webhook URLs
      const { merchantRedirect, serverWebhook } = resolveKashierUrls(request, locale, reference)

      // Create Kashier session
      try {
        const sessionResponse = await createPaymentSession({
          order: reference,
          amount: chargeAmountEGP,
          currency: 'EGP',
          merchantRedirect,
          serverWebhook,
          failureRedirect: true,
          customer: {
            reference: normalizedClientEmail || clientName.trim(),
            name: clientName.trim(),
            email: normalizedClientEmail,
            phone: clientPhone?.trim() || undefined,
          },
          display: locale === 'ar' ? 'ar' : 'en',
        })

        const sessionId = sessionResponse.sessionId || ''
        await bookingsCol.updateOne(
          { _id: insertResult.insertedId },
          { $set: { kashierSessionId: sessionId } },
        )
        await paymentProcessesCol.updateOne(
          { bookingReference: reference },
          { $set: { kashierSessionId: sessionId } },
        )

        return NextResponse.json({
          success: true,
          sessionUrl: sessionResponse.sessionUrl,
          reference,
          sessionId,
          chargedAmountEGP: chargeAmountEGP,
          exchangeRate,
        })
      } catch (kashierErr: any) {
        // Release reserved seat on session creation failure
        await servicesCol.updateOne(
          { _id: serviceDoc._id, 'event.registeredCount': { $gt: 0 } },
          { $inc: { 'event.registeredCount': -1 } },
        )
        await bookingsCol.deleteOne({ _id: insertResult.insertedId })
        throw kashierErr
      }
    }

    // 1-on-1 Consultation
    if (!date || !time) {
      return NextResponse.json(
        { success: false, error: 'Date and time are required for consultation bookings' },
        { status: 400 },
      )
    }

    const minNoticeHours =
      serviceDoc.minNoticeHours !== undefined ? Math.max(0, Number(serviceDoc.minNoticeHours)) : 0
    const bounds = computeSessionBounds(date, time, verifiedDuration, 'Africa/Cairo')
    const now = new Date()

    if (minNoticeHours > 0) {
      const minBookingCutoff = new Date(now.getTime() + minNoticeHours * 60 * 60 * 1000)
      if (bounds.sessionStartAt.getTime() < minBookingCutoff.getTime()) {
        return NextResponse.json(
          { success: false, error: 'This time slot is too close to start time.' },
          { status: 400 },
        )
      }
    } else if (bounds.sessionStartAt.getTime() <= now.getTime()) {
      return NextResponse.json(
        { success: false, error: 'This time slot has already passed. Please select an upcoming time.' },
        { status: 400 },
      )
    }

    const availableSlots = await getExpertSlotsForDate(
      expertId,
      date,
      verifiedDuration,
      verifiedBreak,
      minNoticeHours,
    )
    const slotObj = availableSlots.find((s) => s.time === time)

    if (!slotObj || !slotObj.available) {
      return NextResponse.json(
        {
          success: false,
          error: 'The requested time slot is no longer available. Please select another time.',
        },
        { status: 409 },
      )
    }

    const deliveryMode = serviceDoc.deliveryMode || 'ONLINE'
    const booking = await createExpertBooking({
      reference,
      expertId,
      expertSlug: expertSlug || expertDoc.slug,
      serviceId: serviceDoc._id,
      serviceTitle: verifiedServiceTitle,
      refundPolicy: refundPolicySnapshot,
      acquisitionSource: attribution.acquisitionSource,
      commission: commissionSnapshot,
      date,
      time,
      ...(clientObjId ? { clientId: clientObjId } : {}),
      clientName: clientName.trim(),
      clientEmail: normalizedClientEmail,
      clientPhone: (clientPhone || '').trim(),
      durationMinutes: verifiedDuration,
      amount: originalAmount,
      currency: originalCurrency,
      originalAmount,
      originalCurrency,
      chargedAmountEGP: chargeAmountEGP,
      exchangeRate,
      deliveryMode,
      location: deliveryMode === 'IN_PERSON' ? serviceDoc.location : undefined,
      timezone: 'Africa/Cairo',
      sessionStartAt: bounds.sessionStartAt,
      sessionEndAt: bounds.sessionEndAt,
      rescheduleToken,
      rescheduleDeadlineHours: expertDoc.rescheduleDeadlineHours || 24,
      attendanceStatus: 'pending',
      paymentMethod: 'kashier',
      paymentStatus: 'awaiting_payment',
      status: 'awaiting_payment',
      ...(Array.isArray(intakeAnswers) ? { intakeAnswers } : {}),
    })

    const paymentProcessesCol = await getPaymentProcessesCollection()
    await paymentProcessesCol.insertOne({
      bookingId: booking._id?.toString(),
      bookingReference: reference,
      method: 'kashier',
      amount: originalAmount,
      currency: originalCurrency,
      originalAmount,
      originalCurrency,
      exchangeRate,
      chargedAmountEGP: chargeAmountEGP,
      acquisitionSource: attribution.acquisitionSource,
      commissionPercent: commissionSnapshot.appliedPercent,
      platformFeeAmount: commissionSnapshot.platformFeeAmountEGP,
      expertNetAmount: commissionSnapshot.expertNetAmountEGP,
      status: 'awaiting_payment',
      createdAt: new Date(),
    })

    const { merchantRedirect, serverWebhook } = resolveKashierUrls(request, locale, reference)

    const sessionResponse = await createPaymentSession({
      order: reference,
      amount: chargeAmountEGP,
      currency: 'EGP',
      merchantRedirect,
      serverWebhook,
      failureRedirect: true,
      customer: {
        reference: normalizedClientEmail || clientName.trim(),
        name: clientName.trim(),
        email: normalizedClientEmail,
        phone: clientPhone?.trim() || undefined,
      },
      display: locale === 'ar' ? 'ar' : 'en',
    })

    const sessionId = sessionResponse.sessionId || ''
    const bookingsCol = await getBookingsCollection()
    await bookingsCol.updateOne(
      { _id: booking._id },
      { $set: { kashierSessionId: sessionId } },
    )
    await paymentProcessesCol.updateOne(
      { bookingReference: reference },
      { $set: { kashierSessionId: sessionId } },
    )

    return NextResponse.json({
      success: true,
      sessionUrl: sessionResponse.sessionUrl,
      reference,
      sessionId,
      chargedAmountEGP: chargeAmountEGP,
      exchangeRate,
    })
  } catch (error: any) {
    console.error('[Kashier Create Payment Error]:', error)
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to initiate online payment' },
      { status: 500 },
    )
  }
}

function resolveKashierUrls(request: Request, locale: string, reference: string) {
  const rawOrigin =
    request.headers.get('origin') ||
    (request.headers.get('referer') ? new URL(request.headers.get('referer')!).origin : null) ||
    process.env.NEXT_PUBLIC_APP_URL ||
    ''

  const publicDomain =
    (process.env.KASHIER_WEBHOOK_URL?.startsWith('https://') ? process.env.KASHIER_WEBHOOK_URL : null) ||
    (rawOrigin.startsWith('https://') ? rawOrigin : null) ||
    (process.env.NEXT_PUBLIC_APP_URL?.startsWith('https://') ? process.env.NEXT_PUBLIC_APP_URL : null) ||
    'https://bok-bok-sandy.vercel.app'

  const cleanDomain = publicDomain.replace(/\/$/, '').replace(/\/api\/payments\/kashier\/webhook$/, '')
  const merchantRedirect = `${cleanDomain}/api/payments/kashier/return?locale=${locale}&ref=${reference}`
  const serverWebhook = `${cleanDomain}/api/payments/kashier/webhook`

  return { merchantRedirect, serverWebhook }
}
