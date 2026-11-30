import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import {
  getExpertsCollection,
  getServicesCollection,
  getUsersCollection,
  toObjectId,
} from '@/lib/db'
import { getSession } from '@/lib/auth/session'
import { buildArchivedExpertSlug } from '@/lib/experts/visibility'

export const dynamic = 'force-dynamic'

async function checkAdmin() {
  const session = await getSession()
  if (!session || session.role !== 'admin') {
    return { error: 'Unauthorized: Admin access required', status: 403, session: null }
  }
  return { error: null, status: 200, session }
}

export async function GET(request: Request) {
  try {
    const auth = await checkAdmin()
    if (auth.error || !auth.session) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status })
    }

    const { searchParams } = new URL(request.url)
    const statusParam = searchParams.get('status')

    const expertsCol = await getExpertsCollection()
    const filter: any = {}
    if (statusParam && statusParam !== 'all') {
      filter.status = statusParam
    }

    const experts = await expertsCol.find(filter).sort({ createdAt: -1 }).toArray()
    const formatted = experts.map((e) => ({
      ...e,
      _id: e._id.toString(),
      id: e._id.toString(),
    }))

    return NextResponse.json({ success: true, data: formatted })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch experts' },
      { status: 500 }
    )
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await checkAdmin()
    if (auth.error || !auth.session) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status })
    }

    const body = await request.json()
    const { expertId, action, rejectionReason } = body

    if (!expertId || !action) {
      return NextResponse.json(
        { success: false, error: 'expertId and action are required' },
        { status: 400 }
      )
    }

    const expertObjId = toObjectId(expertId)
    const expertsCol = await getExpertsCollection()

    const updateDoc: any = {
      updatedAt: new Date(),
    }

    if (action === 'approve') {
      const existing = await expertsCol.findOne({ _id: expertObjId })
      if (existing?.pendingInfoUpdate && typeof existing.pendingInfoUpdate === 'object') {
        Object.assign(updateDoc, existing.pendingInfoUpdate)
      }
      updateDoc.status = 'approved'
      updateDoc.approvedAt = new Date()
      updateDoc.approvedBy = new ObjectId(auth.session.userId)
      updateDoc.rejectionReason = null
      updateDoc.hasPendingInfoUpdate = false
      updateDoc.pendingInfoUpdate = null
      updateDoc.pendingInfoRejectionReason = null
    } else if (action === 'reject') {
      updateDoc.status = 'rejected'
      updateDoc.rejectionReason = rejectionReason || 'Profile does not meet directory quality standards.'
    } else if (action === 'suspend') {
      updateDoc.status = 'suspended'
      updateDoc.featuredHome = false
      updateDoc.featuredHomeAt = null
    } else if (action === 'soft_delete') {
      const existing = await expertsCol.findOne({ _id: expertObjId })
      if (!existing) {
        return NextResponse.json({ success: false, error: 'Expert not found' }, { status: 404 })
      }
      const now = new Date()
      const archivedSlug = buildArchivedExpertSlug(existing.slug || expertObjId.toString(), now.getTime())
      updateDoc.status = 'deleted'
      updateDoc.isDeleted = true
      updateDoc.deletedAt = now
      updateDoc.deletedBy = new ObjectId(auth.session.userId)
      updateDoc.featuredHome = false
      updateDoc.featuredHomeAt = null
      updateDoc.hasPendingInfoUpdate = false
      updateDoc.pendingInfoUpdate = null
      updateDoc.originalSlug = existing.originalSlug || existing.slug
      updateDoc.slug = archivedSlug

      await expertsCol.updateOne({ _id: expertObjId }, { $set: updateDoc })

      // Soft-delete & deactivate all services belonging to this expert while keeping DB records intact
      const [servicesCol, usersCol] = await Promise.all([
        getServicesCollection(),
        getUsersCollection(),
      ])
      await Promise.all([
        servicesCol.updateMany(
          { expertId: expertObjId },
          {
            $set: {
              isActive: false,
              isDeleted: true,
              deletedAt: now,
              updatedAt: now,
            },
          }
        ),
        usersCol.updateMany(
          { expertId: expertObjId, role: 'expert' },
          {
            $set: {
              isDeleted: true,
              deletedAt: now,
              status: 'disabled',
              updatedAt: now,
            },
          }
        ),
      ])

      return NextResponse.json({
        success: true,
        message: 'Expert soft-deleted and all associated services archived safely.',
      })
    } else if (action === 'restore') {
      const existing = await expertsCol.findOne({ _id: expertObjId })
      if (!existing) {
        return NextResponse.json({ success: false, error: 'Expert not found' }, { status: 404 })
      }
      const now = new Date()
      let restoredSlug = existing.slug
      if (existing.originalSlug && existing.originalSlug !== existing.slug) {
        const collision = await expertsCol.findOne({
          slug: existing.originalSlug,
          _id: { $ne: expertObjId },
        })
        if (!collision) {
          restoredSlug = existing.originalSlug
        }
      }

      updateDoc.status = 'suspended' // Restore into suspended state so admin can review before re-approving
      updateDoc.isDeleted = false
      updateDoc.deletedAt = null
      updateDoc.deletedBy = null
      updateDoc.slug = restoredSlug

      await expertsCol.updateOne({ _id: expertObjId }, { $set: updateDoc })

      const [servicesCol, usersCol] = await Promise.all([
        getServicesCollection(),
        getUsersCollection(),
      ])
      await Promise.all([
        servicesCol.updateMany(
          { expertId: expertObjId, isDeleted: true },
          {
            $set: {
              isDeleted: false,
              updatedAt: now,
            },
            $unset: {
              deletedAt: '',
            },
          }
        ),
        usersCol.updateMany(
          { expertId: expertObjId, role: 'expert' },
          {
            $set: {
              isDeleted: false,
              status: 'active',
              updatedAt: now,
            },
            $unset: {
              deletedAt: '',
            },
          }
        ),
      ])

      return NextResponse.json({
        success: true,
        message: 'Expert restored to suspended state. Click Unsuspend/Approve when ready to make public.',
      })
    } else if (action === 'approve_info_update') {
      const existing = await expertsCol.findOne({ _id: expertObjId })
      if (existing?.pendingInfoUpdate && typeof existing.pendingInfoUpdate === 'object') {
        Object.assign(updateDoc, existing.pendingInfoUpdate)
      }
      updateDoc.hasPendingInfoUpdate = false
      updateDoc.pendingInfoUpdate = null
      updateDoc.pendingInfoRejectionReason = null
    } else if (action === 'toggle_featured') {
      const existing = await expertsCol.findOne({ _id: expertObjId })
      const newFeatured = !Boolean(existing?.featuredHome)
      updateDoc.featuredHome = newFeatured
      if (newFeatured) {
        updateDoc.featuredHomeAt = new Date()
      } else {
        updateDoc.featuredHomeAt = null
      }
    } else if (action === 'reject_info_update') {
      updateDoc.hasPendingInfoUpdate = false
      updateDoc.pendingInfoUpdate = null
      updateDoc.pendingInfoRejectionReason =
        rejectionReason || 'Requested info changes did not meet verification requirements.'
    }

    await expertsCol.updateOne({ _id: expertObjId }, { $set: updateDoc })

    return NextResponse.json({
      success: true,
      message: `Expert ${action}d successfully`,
    })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update expert' },
      { status: 500 }
    )
  }
}
