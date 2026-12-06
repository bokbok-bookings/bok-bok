'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { BrandLogo } from '@/components/brand/logo'
import { LanguageSwitcher } from '@/components/layout/language-switcher'
import { useLanguage } from '@/lib/i18n/language-context'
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
  }
}

export function DashboardShell({ children, user }: DashboardShellProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { isAr, dir, locale, localeHref } = useLanguage()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const normalizedPathname = pathname.replace(/^\/ar(?=\/|$)/, '') || '/'

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
      router.push(localeHref('/login'))
      router.refresh()
    } catch {
      router.push(localeHref('/login'))
    }
  }

  const navItems = [
    {
      name: locale('Overview', 'نظرة عامة'),
      href: '/dashboard',
    },
    {
      name: locale('Sales & Net Profit', 'المبيعات وصافي الأرباح'),
      href: '/dashboard/analytics',
    },
    {
      name: locale('Services & Offerings', 'الخدمات والعروض'),
      href: '/dashboard/services',
    },
    {
      name: locale('Working Hours & Schedule', 'ساعات العمل والجدول'),
      href: '/dashboard/availability',
    },
    {
      name: locale('Bookings & Receipts', 'الحجوزات والإيصالات'),
      href: '/dashboard/bookings',
    },
    {
      name: locale('Info', 'المعلومات والإعدادات'),
      href: '/dashboard/profile',
    },
  ]

  const isPending = user.status === 'pending_review'
  const isDraft = user.status === 'draft'
  const roleLabel =
    user.accountType === 'organization'
      ? locale('Organization', 'مؤسسة')
      : user.role === 'expert'
        ? locale('Expert', 'خبير')
        : user.role === 'admin'
          ? locale('Admin', 'مشرف')
          : user.role

  return (
    <div dir={dir} className="min-h-screen bg-[#F8FAFC] text-[#14243b] flex flex-col md:flex-row">
      {/* Mobile Top Header */}
      <div className="md:hidden flex items-center justify-between p-4 bg-white border-b border-[#E2E8F0] sticky top-0 z-40">
        <BrandLogo href={localeHref('/')} size="sm" subtitle={locale('Expert Workspace', 'مساحة عمل الخبير')} />
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-bold text-[#14243b]"
          >
            {mobileOpen ? locale('Close', 'إغلاق') : locale('Menu', 'القائمة')}
          </button>
        </div>
      </div>

      {/* Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 start-0 z-50 w-64 shrink-0 bg-white border-e border-[#E2E8F0] flex flex-col transition-transform duration-200 md:sticky md:top-0 md:h-screen md:max-h-screen md:translate-x-0 ${mobileOpen ? 'translate-x-0' : isAr ? 'translate-x-full' : '-translate-x-full'
          }`}
      >
        {/* Brand Header */}
        <div className="p-6 border-b border-[#E2E8F0] flex items-center justify-between">
          <BrandLogo href={localeHref('/')} size="sm" subtitle={locale('Expert Workspace', 'مساحة عمل الخبير')} />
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
              <p className="text-xs font-bold text-[#14243b] truncate">{user.displayName}</p>
              <span className="inline-block mt-0.5 rounded-full bg-secondary border border-accent/40 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-primary">
                {roleLabel}
              </span>
            </div>
          </div>
          {user.status && (
            <div className="mt-3 pt-2.5 border-t border-[#E2E8F0] flex items-center justify-between text-[11px]">
              <span className="text-[#8b94a1]">{locale('Status:', 'الحالة:')}</span>
              <span
                className={`font-bold ${user.status === 'approved'
                  ? 'text-emerald-700'
                  : user.status === 'pending_review'
                    ? 'text-amber-700'
                    : 'text-neutral-500'
                  }`}
              >
                {user.status === 'approved'
                  ? locale('Live & Approved', 'معتمد ونشط')
                  : user.status === 'pending_review'
                    ? locale('In Review', 'قيد المراجعة')
                    : locale('Draft Profile', 'مسودة')}
              </span>
            </div>
          )}
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const isActive =
              item.href === '/dashboard'
                ? normalizedPathname === '/dashboard'
                : normalizedPathname.startsWith(item.href)

            return (
              <Link
                key={item.href}
                href={localeHref(item.href)}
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
          <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
            <span className="text-[11px] font-bold text-[#637084]">{locale('Language', 'اللغة')}</span>
            <LanguageSwitcher />
          </div>

          {user.slug && (
            <Link
              href={localeHref(`/experts/${user.slug}`)}
              target="_blank"
              className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-[#637084] hover:bg-[#F8FAFC] hover:text-[#14243b]"
            >
              <span>{locale('View Public Page', 'عرض صفحتك العامة')}</span>
              <span className="text-[10px] text-[#8b94a1]">↗</span>
            </Link>
          )}


          <Link
            href={localeHref('/experts')}
            onClick={() => setMobileOpen(false)}
            className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-[#637084] hover:bg-[#F8FAFC] hover:text-[#14243b]"
          >
            <span>{locale('View the Market', 'تصفح السوق')}</span>
            <span className="text-[10px] text-[#8b94a1]">↗</span>
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 transition disabled:opacity-50"
          >
            <span>{loggingOut ? locale('Signing out...', 'جاري تسجيل الخروج...') : locale('Sign Out', 'تسجيل الخروج')}</span>
            <span>{isAr ? '←' : '→'}</span>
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
          <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-center justify-between gap-3">
            <div>
              <strong className="font-bold">
                {locale(
                  'Your profile is currently under review by our team.',
                  'ملفك الشخصي قيد المراجعة حالياً من قِبل فريقنا.'
                )}
              </strong>
              <p className="mt-0.5 text-amber-800">
                {locale(
                  'You can configure your services, availability, and profile. Once approved by an administrator, your profile will be publicly bookable.',
                  'يمكنك إعداد خدماتك وأوقات العمل وملفك الشخصي. بمجرد موافقة الإدارة، ستصبح صفحتك متاحة للحجز للجمهور.'
                )}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-amber-200 px-3 py-1 font-bold text-[10px] uppercase tracking-wider text-amber-900">
              {locale('Pending Approval', 'بانتظار الموافقة')}
            </span>
          </div>
        )}

        {isDraft && (
          <div className="mb-6 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900 flex items-center justify-between gap-3">
            <div>
              <strong className="font-bold">
                {locale('Profile Setup in Progress', 'جاري استكمال إعداد الملف الشخصي')}
              </strong>
              <p className="mt-0.5 text-blue-800">
                {locale(
                  'Complete your details and services, then submit for review to go live.',
                  'أكمل بياناتك وخدماتك ثم أرسل الملف للمراجعة لتفعيل حسابك.'
                )}
              </p>
            </div>
            <Link
              href={localeHref('/onboarding')}
              className="shrink-0 rounded-full bg-blue-600 px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-blue-700"
            >
              {locale('Continue Onboarding →', 'متابعة التسجيل ←')}
            </Link>
          </div>
        )}

        {children}
      </main>
    </div>
  )
}
