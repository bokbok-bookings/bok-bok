import { NextResponse } from 'next/server'
import { getExpertsCollection, toObjectId } from '@/lib/db'
import { getSession } from '@/lib/auth/session'
import { isExpertDeleted, PUBLIC_ACTIVE_EXPERT_FILTER } from '@/lib/experts/visibility'
import { isAllowedMvpCategory, isRemovedCategory } from '@/lib/data/categories'
import { getServerGeo } from '@/lib/geo/server'
import { getExpertSubscription, getExpertSubscriptionMap } from '@/lib/subscriptions/server'
import { canExpertSellInMarket, getEffectivePlan } from '@/lib/subscriptions/entitlements'

export const dynamic = 'force-dynamic'

function sanitizePublicExpert(expert: any) {
  const {
    phone: _phone,
    whatsapp: _whatsapp,
    socialLinks: _socialLinks,
    nationalIdFrontUrl: _idFront,
    nationalIdBackUrl: _idBack,
    commercialRegisterUrl: _commRegUrl,
    taxIdDocumentUrl: _taxDocUrl,
    commercialRegisterNumber: _commRegNum,
    taxNumber: _taxNum,
    bankAccount: _bankAccount,
    instapayUsername: _instapay,
    preferredPayoutMethod: _payoutMethod,
    suggestedCategory: _suggestedCategory,
    pendingInfoUpdate: _pendingInfoUpdate,
    hasPendingInfoUpdate: _hasPendingInfoUpdate,
    pendingInfoSubmittedAt: _pendingInfoSubmittedAt,
    pendingInfoRejectionReason: _pendingInfoRejectionReason,
    ...publicExpert
  } = expert
  return {
    ...publicExpert,
    _id: expert._id.toString(),
    id: expert._id.toString(),
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const slug = searchParams.get('slug')
    const id = searchParams.get('id')
    const category = searchParams.get('category')
    const tag = searchParams.get('tag')
    const q = searchParams.get('q')
    const featuredHome = searchParams.get('featuredHome')

    // Reject removed or unapproved category filter queries
    if (category && category !== 'All' && category !== 'All experts') {
      if (isRemovedCategory(category) || !isAllowedMvpCategory(category)) {
        return NextResponse.json({ success: true, data: [] })
      }
    }

    const expertsCol = await getExpertsCollection()

    // 1. Fetch single expert by slug or ID
    if (slug || id) {
      const query: any = {}
      if (slug) query.slug = slug
      if (id) {
        try {
          query._id = toObjectId(id)
        } catch {
          return NextResponse.json({ success: false, error: 'Invalid ID' }, { status: 400 })
        }
      }

      const expert = await expertsCol.findOne(query)
      if (!expert || isExpertDeleted(expert)) {
        return NextResponse.json({ success: false, error: 'Expert not found' }, { status: 404 })
      }

      // Check access if not approved
      if (expert.status && expert.status !== 'approved') {
        const session = await getSession()
        const isOwner = session && session.expertId === expert._id.toString()
        const isAdmin = session && session.role === 'admin'
        if (!isOwner && !isAdmin) {
          return NextResponse.json(
            {
              success: false,
              error:
                expert.status === 'suspended'
                  ? 'Expert profile is currently suspended'
                  : 'Expert profile is currently under review',
            },
            { status: 403 }
          )
        }
      }

      const [geo, expertSub] = await Promise.all([
        getServerGeo(request),
        getExpertSubscription(expert._id),
      ])

      return NextResponse.json({
        success: true,
        data: {
          ...sanitizePublicExpert(expert),
          effectivePlan: getEffectivePlan(expertSub),
          isAvailableInVisitorMarket: canExpertSellInMarket(expertSub, geo.market),
        },
      })
    }

    // 2. Fetch list of approved experts (excluding suspended, rejected, pending, and soft-deleted)
    const filter: any = {
      ...PUBLIC_ACTIVE_EXPERT_FILTER,
    }

    if (category && category !== 'All' && category !== 'All experts') {
      filter.$and = filter.$and || []
      filter.$and.push({
        $or: [
          { categorySlug: category },
          { categorySlugs: category },
          { 'categories.categorySlug': category },
          { tags: category },
        ],
      })
    }

    if (tag) {
      filter.tags = tag
    }

    if (featuredHome === 'true') {
      filter.featuredHome = true
    }

    if (q) {
      const sanitizedQ = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const regex = new RegExp(sanitizedQ, 'i')
      filter.$and = filter.$and || []
      filter.$and.push({
        $or: [
          { name: regex },
          { role: regex },
          { location: regex },
          { tags: regex },
          { about: regex },
          { bio: regex },
        ],
      })
    }

    const [docs, geo] = await Promise.all([
      expertsCol
        .find(filter)
        .sort({ featuredHome: -1, rating: -1, reviews: -1, createdAt: -1 })
        .toArray(),
      getServerGeo(request),
    ])

    const visitorMarket = geo.market
    const subscriptionMap = await getExpertSubscriptionMap(docs.map((e) => e._id))

    const formatted = docs
      .filter((e) => !e.categorySlug || !isRemovedCategory(e.categorySlug))
      .filter((e) => {
        const sub = subscriptionMap.get(e._id.toString())
        return canExpertSellInMarket(sub, visitorMarket)
      })
      .map((e) => {
        const sub = subscriptionMap.get(e._id.toString())
        return {
          ...sanitizePublicExpert(e),
          effectivePlan: getEffectivePlan(sub),
        }
      })

    return NextResponse.json({
      success: true,
      visitorMarket,
      data: formatted,
    })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch experts' },
      { status: 500 }
    )
  }
}
