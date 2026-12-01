'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Crown } from 'lucide-react'
import { BrandLogo } from '@/components/brand/logo'
import type { UserRole, ExpertStatus } from '@/lib/db'

interface DashboardShellProps {
  children: React.ReactNode
  user: {
    userId: string
    email: string
    displayName: string
    role: UserRole
    expertId?: string
    status?: ExpertStatus
    slug?: string
    avatarUrl?: string
    accountType?: 'expert' | 'organization'
    isPro?: boolean
  }
}

export function DashboardShell({ children, user }: DashboardShellProps) {
  const pathname = usePathname()
  const router = useRouter()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
      router.push('/login')
      router.refresh()
    } catch {
      router.push('/login')
    }
  }

  const navItems = [
    {
      name: 'Overview',
      href: '/dashboard',
    },
    {
      name: 'Sales & Net Profit',
      href: '/dashboard/analytics',
    },
    {
      name: 'Services & Offerings',
      href: '/dashboard/services',
    },
    {
      name: 'Working Hours & Schedule',
      href: '/dashboard/availability',
    },
    {
      name: 'Bookings & Receipts',
      href: '/dashboard/bookings',
    },
    {
      name: 'Subscription & Billing',
      href: '/dashboard/billing',
    },
    {
      name: 'Info',
      href: '/dashboard/profile',
    },
  ]

  const isPending = user.status === 'pending_review'
  const isDraft = user.status === 'draft'

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#14243b] flex flex-col md:flex-row">
      {/* Mobile Top Header */}
      <div className="md:hidden flex items-center justify-between p-4 bg-white border-b border-[#E2E8F0] sticky top-0 z-40">
        <BrandLogo href="/" size="sm" subtitle="Expert Workspace" />
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-bold text-[#14243b]"
        >
          {mobileOpen ? 'Close' : 'Menu'}
        </button>
      </div>

      {/* Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 shrink-0 bg-white border-r border-[#E2E8F0] flex flex-col transition-transform duration-200 md:sticky md:top-0 md:h-screen md:max-h-screen md:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
      >
        {/* Brand Header */}
        <div className="p-6 border-b border-[#E2E8F0] flex items-center justify-between">
          <BrandLogo href="/" size="sm" subtitle="Expert Workspace" />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="md:hidden text-xs font-bold text-[#637084]"
          >
            ✕
          </button>
        </div>

        {/* User Card */}
        <div className="p-4 mx-4 my-4 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0]">
          <div className="flex items-center gap-3">
            <div className="relative size-10 shrink-0 overflow-hidden rounded-full bg-[#14243b] text-white flex items-center justify-center font-bold text-xs uppercase border border-[#E2E8F0]">
              {user.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatarUrl}
                  alt={user.displayName}
                  className="size-full object-cover"
                />
              ) : (
                user.displayName.charAt(0)
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <p className="text-xs font-bold text-[#14243b] truncate">{user.displayName}</p>
                {user.isPro && (
                  <span
                    title="BokBok Pro"
                    className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-accent"
                  >
                    <Crown className="h-2.5 w-2.5" />
                    Pro
                  </span>
                )}
              </div>
              <span className="inline-block mt-0.5 rounded-full bg-secondary border border-accent/40 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-primary">
                {user.accountType === 'organization' ? 'Organization' : user.role}
              </span>
            </div>
          </div>
          {user.status && (
            <div className="mt-3 pt-2.5 border-t border-[#E2E8F0] flex items-center justify-between text-[11px]">
              <span className="text-[#8b94a1]">Status:</span>
              <span
                className={`font-bold ${user.status === 'approved'
                    ? 'text-emerald-700'
                    : user.status === 'pending_review'
                      ? 'text-amber-700'
                      : 'text-neutral-500'
                  }`}
              >
                {user.status === 'approved'
                  ? 'Live & Approved'
                  : user.status === 'pending_review'
                    ? 'In Review'
                    : 'Draft Profile'}
              </span>
            </div>
          )}
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const isActive =
              item.href === '/dashboard'
                ? pathname === '/dashboard'
                : pathname.startsWith(item.href)

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${isActive
                    ? 'bg-[#14243b] text-white'
                    : 'text-[#637084] hover:bg-[#F8FAFC] hover:text-[#14243b]'
                  }`}
              >
                <span>{item.name}</span>
                {isActive && <span className="text-[10px] text-accent font-black">●</span>}
              </Link>
            )
          })}
        </nav>

        {/* Footer Actions */}
        <div className="p-4 border-t border-[#E2E8F0] space-y-2">
          {user.slug && (
            <Link
              href={`/experts/${user.slug}`}
              target="_blank"
              className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-[#637084] hover:bg-[#F8FAFC] hover:text-[#14243b]"
            >
              <span>View Public Page</span>
              <span className="text-[10px] text-[#8b94a1]">↗</span>
            </Link>
          )}

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 transition disabled:opacity-50"
          >
            <span>{loggingOut ? 'Signing out...' : 'Sign Out'}</span>
            <span>→</span>
          </button>
        </div>
      </aside>

      {/* Backdrop for mobile */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 bg-black/20 z-40 md:hidden"
        />
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 p-5 sm:p-8 lg:p-10 overflow-y-auto max-w-6xl">
        {isPending && (
          <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-center justify-between">
            <div>
              <strong className="font-bold">Your profile is currently under review by our team.</strong>
              <p className="mt-0.5 text-amber-800">
                You can configure your services, availability, and profile. Once approved by an administrator, your profile will be publicly bookable.
              </p>
            </div>
            <span className="rounded-full bg-amber-200 px-3 py-1 font-bold text-[10px] uppercase tracking-wider text-amber-900">
              Pending Approval
            </span>
          </div>
        )}

        {isDraft && (
          <div className="mb-6 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900 flex items-center justify-between">
            <div>
              <strong className="font-bold">Profile Setup in Progress</strong>
              <p className="mt-0.5 text-blue-800">
                Complete your details and services, then submit for review to go live.
              </p>
            </div>
            <Link
              href="/onboarding"
              className="rounded-full bg-blue-600 px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-blue-700"
            >
              Continue Onboarding →
            </Link>
          </div>
        )}

        {children}
      </main>
    </div>
  )
}
