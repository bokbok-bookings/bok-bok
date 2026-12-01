import React from 'react'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { ObjectId } from 'mongodb'
import { verifySession } from '@/lib/auth/dal'
import { getExpertsCollection } from '@/lib/db'
import { getExpertSubscription } from '@/lib/subscriptions/server'
import { hasProAccess } from '@/lib/subscriptions/entitlements'
import { DashboardShell } from '@/components/dashboard/dashboard-shell'

export const metadata: Metadata = {
  title: 'Bok Bok · Expert Workspace',
  robots: { index: false, follow: false },
}

export default async function ExpertDashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await verifySession()

  if (session.role === 'client') {
    redirect('/account')
  }

  // If admin tries to access /dashboard, they can view or use /admin
  let expertDoc = null
  let expertSub = null
  if (session.expertId) {
    const expertsCol = await getExpertsCollection()
    try {
      ;[expertDoc, expertSub] = await Promise.all([
        expertsCol.findOne({ _id: new ObjectId(session.expertId) }),
        getExpertSubscription(session.expertId),
      ])
    } catch {
      expertDoc = null
      expertSub = null
    }
  }

  if (session.role === 'expert' && (expertDoc?.isDeleted || expertDoc?.status === 'deleted')) {
    redirect('/login?error=account_deleted')
  }

  return (
    <DashboardShell
      user={{
        userId: session.userId,
        email: session.email,
        displayName: expertDoc?.name || session.displayName,
        role: session.role,
        expertId: session.expertId,
        status: expertDoc?.status,
        slug: expertDoc?.slug,
        avatarUrl: expertDoc?.avatarUrl || expertDoc?.image || '',
        accountType: expertDoc?.accountType,
        isPro: hasProAccess(expertSub),
      }}
    >
      {children}
    </DashboardShell>
  )
}
