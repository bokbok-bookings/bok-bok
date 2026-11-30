import React from 'react'
import { verifySession } from '@/lib/auth/dal'
import { getExpertsCollection, toObjectId } from '@/lib/db'
import { EarningsAnalyticsView } from '@/components/dashboard/earnings-analytics-view'

export const dynamic = 'force-dynamic'

export default async function ExpertAnalyticsPage() {
  const session = await verifySession()

  let expertDoc = null
  if (session.expertId) {
    try {
      const expertsCol = await getExpertsCollection()
      expertDoc = await expertsCol.findOne({ _id: toObjectId(session.expertId) })
    } catch {
      expertDoc = null
    }
  }

  return (
    <EarningsAnalyticsView
      mode="expert"
      expertSlug={expertDoc?.slug || ''}
      expertId={session.expertId || expertDoc?._id.toString() || ''}
    />
  )
}
