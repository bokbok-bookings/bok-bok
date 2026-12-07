import React from 'react'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { verifySession } from '@/lib/auth/dal'
import {
  getBookingsCollection,
  getExpertsCollection,
  getPushSubscriptionsCollection,
  getServicesCollection,
  getUsersCollection,
} from '@/lib/db'
import { AdminShell, type AdminShellCounts } from '@/components/admin/admin-shell'

export const metadata: Metadata = {
  title: 'Bok Bok · Administrator Console',
  robots: { index: false, follow: false },
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await verifySession()

  if (session.role !== 'admin') {
    redirect('/login?callbackUrl=/admin')
  }

  let counts: AdminShellCounts = {
    pendingBookings: 0,
    pendingExperts: 0,
    pendingServices: 0,
    totalExperts: 0,
    totalUsers: 0,
    subscribedDevices: 0,
  }

  try {
    const [bookingsCol, expertsCol, servicesCol, usersCol, pushSubsCol] = await Promise.all([
      getBookingsCollection(),
      getExpertsCollection(),
      getServicesCollection(),
      getUsersCollection(),
      getPushSubscriptionsCollection(),
    ])

    const [
      pendingBookings,
      pendingExperts,
      pendingServices,
      totalExperts,
      totalUsers,
      subscribedDevices,
    ] = await Promise.all([
      bookingsCol.countDocuments({
        status: { $in: ['awaiting_verification', 'pending', 'awaiting_payment'] },
      }),
      expertsCol.countDocuments({
        isDeleted: { $ne: true },
        $or: [{ status: 'pending_review' }, { hasPendingInfoUpdate: true }],
      }),
      servicesCol.countDocuments({
        isDeleted: { $ne: true },
        $or: [{ approvalStatus: 'pending' }, { hasPendingEdit: true }],
      }),
      expertsCol.countDocuments({ isDeleted: { $ne: true } }),
      usersCol.countDocuments({}),
      pushSubsCol.countDocuments({ isActive: true }),
    ])

    counts = {
      pendingBookings,
      pendingExperts,
      pendingServices,
      totalExperts,
      totalUsers,
      subscribedDevices,
    }
  } catch (err) {
    console.warn('Failed to fetch admin sidebar counts:', err)
  }

  return (
    <AdminShell
      user={{
        userId: session.userId,
        email: session.email,
        displayName: session.displayName,
        role: session.role,
      }}
      counts={counts}
    >
      {children}
    </AdminShell>
  )
}

