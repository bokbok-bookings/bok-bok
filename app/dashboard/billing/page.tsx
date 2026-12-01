import React, { Suspense } from 'react'
import { verifySession } from '@/lib/auth/dal'
import { BillingManager } from '@/components/dashboard/billing-manager'

export const dynamic = 'force-dynamic'

export default async function ExpertBillingPage() {
  await verifySession()

  return (
    <Suspense fallback={<div className="py-16 text-center text-sm text-[#637084]">Loading billing...</div>}>
      <BillingManager />
    </Suspense>
  )
}
