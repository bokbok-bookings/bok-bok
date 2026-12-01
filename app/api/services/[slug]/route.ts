import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import { getServicesCollection, getExpertsCollection, getReviewsCollection, toObjectId } from '@/lib/db'
import { isAllowedMvpCategory, isAllowedMvpSubcategory } from '@/lib/data/categories'
import { stripUnverifiedAccreditationClaims } from '@/lib/services/service-validation'
import { getServerGeo } from '@/lib/geo/server'
import {
  isServiceAvailableInMarket,
  getServicePriceForMarket,
  getServiceMarkets,
} from '@/lib/geo/markets'
import { isExpertPubliclyActive } from '@/lib/experts/visibility'
import { getExpertSubscription } from '@/lib/subscriptions/server'
import { getEffectiveServiceMarkets } from '@/lib/subscriptions/entitlements'

export const dynamic = 'force-dynamic'

interface RouteProps {
  params: Promise<{ slug: string }> | { slug: string }
}

export async function GET(request: Request, { params }: RouteProps) {
  try {
    const resolvedParams = await Promise.resolve(params)
    const { slug } = resolvedParams

    if (!slug) {
      return NextResponse.json({ success: false, error: 'Service slug is required' }, { status: 400 })
    }

    const servicesCol = await getServicesCollection()
    const expertsCol = await getExpertsCollection()

    // 1. Try finding by unique slug
    let serviceDoc = await servicesCol.findOne({ slug, isActive: true })

    // 2. Fallback to ID if someone visits with an ObjectId
    if (!serviceDoc && ObjectId.isValid(slug)) {
      try {
        serviceDoc = await servicesCol.findOne({ _id: toObjectId(slug), isActive: true })
      } catch {
        // continue
      }
    }

    if (
      !serviceDoc ||
      serviceDoc.isDeleted ||
      serviceDoc.approvalStatus !== 'approved' ||
      serviceDoc.serviceKind === 'GENERAL_SERVICE' ||
      !isAllowedMvpCategory(serviceDoc.categorySlug) ||
      !isAllowedMvpSubcategory(serviceDoc.categorySlug, serviceDoc.subcategorySlug) ||
      (serviceDoc.requiresLicensingReview &&
        serviceDoc.licensingReviewStatus !== 'licensing_approved')
    ) {
      return NextResponse.json(
        { success: false, error: 'Offer not found, inactive, or pending compliance review' },
        { status: 404 }
      )
    }

    const reviewsCol = await getReviewsCollection()
    const [expert, serviceReviews] = await Promise.all([
      expertsCol.findOne({ _id: serviceDoc.expertId }),
      reviewsCol
        .find({ serviceId: serviceDoc._id })
        .sort({ createdAt: -1 })
        .project({ clientEmail: 0, platformFeedback: 0 })
        .toArray(),
    ])

    if (!isExpertPubliclyActive(expert)) {
      return NextResponse.json(
        { success: false, error: 'Offer not found or expert is currently unavailable' },
        { status: 404 }
      )
    }

    const computedReviewsCount =
      serviceReviews.length > 0 ? serviceReviews.length : Number(serviceDoc.reviewsCount || 0)
    const computedRating =
      serviceReviews.length > 0
        ? Number(
            (
              serviceReviews.reduce((sum, r) => sum + Number(r.serviceRating || r.expertRating || 5), 0) /
              serviceReviews.length
            ).toFixed(1)
          )
        : Number(serviceDoc.rating || 0)

    const verifiedAccreditation = Boolean(serviceDoc.hasVerifiedAccreditationAuthorization)
    const safeTitle = verifiedAccreditation
      ? serviceDoc.title
      : {
          en: stripUnverifiedAccreditationClaims(serviceDoc.title?.en || ''),
          ar: stripUnverifiedAccreditationClaims(serviceDoc.title?.ar || ''),
        }
    const safeDescription = verifiedAccreditation
      ? serviceDoc.description
      : {
          en: stripUnverifiedAccreditationClaims(serviceDoc.description?.en || ''),
          ar: stripUnverifiedAccreditationClaims(serviceDoc.description?.ar || ''),
        }

    const safeEvent = serviceDoc.event
      ? (() => {
          const { joinUrl, recordingUrl, materials, ...rest } = serviceDoc.event
          return {
            ...rest,
            hasRecording: Boolean(recordingUrl),
            materialsCount: Array.isArray(materials) ? materials.length : 0,
          }
        })()
      : undefined

    const [geo, expertSub] = await Promise.all([
      getServerGeo(request),
      getExpertSubscription(serviceDoc.expertId),
    ])
    const visitorMarket = geo.market
    const availableMarkets = getEffectiveServiceMarkets(serviceDoc, expertSub)
    const isAvailableInVisitorMarket = availableMarkets.includes(visitorMarket)
    const resolvedPrice = getServicePriceForMarket(
      { ...serviceDoc, availableMarkets },
      visitorMarket,
    )

    const formatted = {
      ...serviceDoc,
      isAvailableInVisitorMarket,
      visitorMarket: geo.market,
      visitorCountry: geo.country,
      resolvedPrice,
      availableMarkets,
      ...(safeEvent ? { event: safeEvent } : {}),
      title: safeTitle,
      description: safeDescription,
      rating: computedRating,
      reviewsCount: computedReviewsCount,
      reviews: serviceReviews.map((r) => ({
        ...r,
        _id: r._id.toString(),
        bookingId: r.bookingId?.toString(),
        expertId: r.expertId?.toString(),
        serviceId: r.serviceId?.toString(),
        clientId: r.clientId?.toString(),
      })),
      adultsOnly: true,
      minimumAge: 18,
      _id: serviceDoc._id.toString(),
      expertId: serviceDoc.expertId.toString(),
      slug: serviceDoc.slug || serviceDoc._id.toString(),
      thumbnailUrl:
        serviceDoc.thumbnailUrl ||
        (serviceDoc.categorySlug ? `/categories/${serviceDoc.categorySlug}.png` : undefined),
      expert: expert
        ? {
            name: expert.name,
            slug: expert.slug,
            role: expert.role,
            location: expert.location,
            image: expert.image || expert.avatarUrl || '/experts/layla.png',
            rating: expert.reviews && Number(expert.reviews) > 0 ? expert.rating : '',
            reviews: expert.reviews || 0,
            bio: expert.bio || expert.about || '',
          }
        : null,
    }

    return NextResponse.json({
      success: true,
      data: formatted,
      isAvailableInVisitorMarket,
      visitorMarket: geo.market,
      visitorCountry: geo.country,
      currency: geo.marketInfo.currency,
    })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch service' },
      { status: 500 }
    )
  }
}
