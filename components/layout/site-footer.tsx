'use client'

import React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BrandLogo } from '@/components/brand/logo'
import { ShieldCheck, Phone } from 'lucide-react'
import { useLanguage } from '@/lib/i18n/language-context'
import { LanguageSwitcher } from './language-switcher'

function InstagramIcon({ size = 14, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  )
}

// Routes where the standard public footer must NOT appear
const HIDDEN_PATH_PREFIXES = [
  '/dashboard',
  '/expert-dashboard',
  '/admin',
  '/login',
  '/signup',
  '/onboarding',
]

export function SiteFooter() {
  const pathname = usePathname() || ''
  const { isAr, t, localeHref } = useLanguage()

  // Normalize path for hidden checks (remove /ar prefix if present)
  const normalizedPath = pathname.replace(/^\/ar/, '') || '/'

  // Hide on dashboard, admin, auth, and onboarding screens
  const isHidden = HIDDEN_PATH_PREFIXES.some(
    (prefix) => normalizedPath === prefix || normalizedPath.startsWith(prefix + '/')
  )

  if (isHidden) {
    return null
  }

  const currentYear = new Date().getFullYear()

  return (
    <footer className="w-full border-t border-border bg-surface text-foreground transition-colors">
      <div className="mx-auto max-w-[1280px] px-5 py-14 sm:px-8 lg:px-12">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-5">
          {/* Brand Column */}
          <div className="space-y-4 lg:col-span-2">
            <BrandLogo href={localeHref('/')} size="md" />
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              {t.footer.description}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-2 rounded-full bg-secondary border border-accent/30 px-3 py-1 text-[11px] font-bold text-primary">
                <ShieldCheck size={14} className="text-primary" />
                <span>{t.footer.verifiedBadge}</span>
              </div>
              <a
                href="https://www.instagram.com/bokbok.bookings/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Bok Bok on Instagram"
                className="inline-flex items-center gap-1.5 rounded-full bg-background border border-border px-3 py-1 text-[11px] font-bold text-primary hover:border-accent hover:bg-secondary/60 transition-colors"
              >
                <InstagramIcon size={14} className="text-primary" />
                <span>@bokbok.bookings</span>
              </a>
            </div>
          </div>

          {/* Formats Column */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-primary">
              {t.footer.marketplaceFormats}
            </h4>
            <ul className="mt-4 space-y-2.5 text-xs text-muted-foreground">
              <li>
                <Link href={localeHref('/consultations')} className="hover:text-primary transition-colors">
                  {t.header.consultations}
                </Link>
              </li>
              <li>
                <Link href={localeHref('/workshops')} className="hover:text-primary transition-colors">
                  {t.header.workshops}
                </Link>
              </li>
              <li>
                <Link href={localeHref('/webinars')} className="hover:text-primary transition-colors">
                  {t.header.webinars}
                </Link>
              </li>
              <li>
                <Link href={localeHref('/explore')} className="hover:text-primary transition-colors">
                  {t.header.explore}
                </Link>
              </li>
              <li>
                <Link href={localeHref('/experts')} className="hover:text-primary transition-colors">
                  {t.header.experts}
                </Link>
              </li>
            </ul>
          </div>

          {/* Platform Column */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-primary">
              {t.footer.learnDiscover}
            </h4>
            <ul className="mt-4 space-y-2.5 text-xs text-muted-foreground">
              <li>
                <Link href={localeHref('/how-it-works')} className="hover:text-primary transition-colors">
                  {t.header.howItWorks}
                </Link>
              </li>
              <li>
                <Link href={localeHref('/signup')} className="hover:text-primary transition-colors">
                  {t.footer.applyAsExpert}
                </Link>
              </li>
              <li>
                <Link href={localeHref('/login')} className="hover:text-primary transition-colors">
                  {t.footer.expertSignIn}
                </Link>
              </li>
            </ul>
          </div>

          {/* Legal & Trust Column */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-primary">
              {t.footer.trustSupport}
            </h4>
            <ul className="mt-4 space-y-2.5 text-xs text-muted-foreground">
              <li>
                <Link href={localeHref('/contact')} className="hover:text-primary transition-colors font-semibold text-foreground/90">
                  {isAr ? 'تواصل معنا والآراء والاقتراحات' : 'Contact & Recommendations'}
                </Link>
              </li>
              <li>
                <a
                  href="tel:+201558894495"
                  className="inline-flex items-center gap-1.5 hover:text-primary transition-colors font-medium text-foreground/90"
                >
                  <Phone size={13} />
                  <span dir="ltr">01558894495</span>
                </a>
              </li>
              <li>
                <a
                  href="https://www.instagram.com/bokbok.bookings/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-primary transition-colors"
                >
                  <InstagramIcon size={13} />
                  <span>{isAr ? 'إنستجرام (@bokbok.bookings)' : 'Instagram (@bokbok.bookings)'}</span>
                </a>
              </li>
              {/* <li>
                <Link href={localeHref('/terms')} className="hover:text-primary transition-colors">
                  {isAr ? 'الشروط والأحكام' : 'Terms & Conditions'}
                </Link>
              </li>
              <li>
                <Link href={localeHref('/privacy')} className="hover:text-primary transition-colors">
                  {isAr ? 'سياسة الخصوصية' : 'Privacy Policy'}
                </Link>
              </li>
              <li>
                <Link href={localeHref('/refund-policy')} className="hover:text-primary transition-colors">
                  {isAr ? 'سياسة الإلغاء والاسترداد' : 'Refund & Cancellation Policy'}
                </Link>
              </li>
              <li>
                <Link href={localeHref('/how-it-works')} className="hover:text-primary transition-colors">
                  {isAr ? 'آلية التحقق والاعتماد' : 'Verification Process'}
                </Link>
              </li>
              <li>
                <span className="text-muted-foreground/80 cursor-default">
                  {t.footer.specialistsTransfers}
                </span>
              </li>
              <li>
                <span className="text-muted-foreground/80 cursor-default">
                  {t.footer.mvpScope}
                </span>
              </li>
              <li>
                <span className="text-muted-foreground/80 cursor-default">
                  {t.footer.approvedTaxonomy}
                </span>
              </li> */}
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row">
          <p>© {currentYear} Bok Bok. {t.footer.allRightsReserved}</p>
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
            <Link href={localeHref('/terms')} className="hover:text-primary transition-colors">
              {isAr ? 'الشروط والأحكام' : 'Terms & Conditions'}
            </Link>
            <span>•</span>
            <Link href={localeHref('/privacy')} className="hover:text-primary transition-colors">
              {isAr ? 'سياسة الخصوصية' : 'Privacy Policy'}
            </Link>
            <span>•</span>
            <Link href={localeHref('/refund-policy')} className="hover:text-primary transition-colors">
              {isAr ? 'سياسة الاسترداد' : 'Refund Policy'}
            </Link>
            <span>•</span>
            <LanguageSwitcher dropUp />
          </div>
        </div>
      </div>
    </footer>
  )
}

export default SiteFooter
