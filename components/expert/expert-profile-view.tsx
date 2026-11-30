'use client'

import Image from 'next/image'
import Link from 'next/link'
import React, { useState, useEffect, useMemo } from 'react'
import { Clock, AlertCircle, ChevronLeft, ChevronRight, Star, CheckCircle2, Users, Video, CreditCard, ShieldCheck } from 'lucide-react'
import { getExpertBySlug } from '@/lib/data/experts'
import { getSubcategoryLabel } from '@/lib/data/categories'
import type { DayAvailability, TimeSlot } from '@/lib/data/availability'
import { formatDateLabel, formatSlotLabel } from '@/lib/data/availability'
import { CloudinaryUploadWidget } from '@/components/ui/cloudinary-upload-widget'
import { useLanguage } from '@/lib/i18n/language-context'
import { Share2, Check } from 'lucide-react'
import { buildExpertReferralUrl } from '@/lib/services/commission'

interface ServiceItem {
  _id: string
  slug?: string
  title: { en: string; ar: string }
  description: { en: string; ar: string }
  thumbnailUrl?: string
  intendedAudience?: { en: string; ar: string }
  categorySlug?: string
  subcategorySlug?: string
  durationMinutes: number
  breakAfterMinutes: number
  bookingType?: string
  serviceKind?: string
  pricing: {
    baseCurrency: string
    prices: Record<string, number>
  }
  rating?: number
  reviewsCount?: number
  isMostBooked?: boolean
}

export function ExpertProfileView({ slug }: { slug: string }) {
  const { isAr, localeHref } = useLanguage()

  const [profile, setProfile] = useState<any>(null)
  const [loadingProfile, setLoadingProfile] = useState(true)
  const [notFound, setNotFound] = useState(false)

  // Services
  const [services, setServices] = useState<ServiceItem[]>([])
  const [selectedService, setSelectedService] = useState<ServiceItem | null>(null)
  const [loadingServices, setLoadingServices] = useState(true)
  const [servicesMeta, setServicesMeta] = useState<{
    totalCount?: number
    pendingCount?: number
    hasServices?: boolean
    hasPending?: boolean
  } | null>(null)

  // Booking states
  const [days, setDays] = useState<DayAvailability[]>([])
  const [loadingDays, setLoadingDays] = useState(true)
  const [selectedDate, setSelectedDate] = useState<string>('')
  const [selectedMonth, setSelectedMonth] = useState<string>('all')

  const availableMonths = useMemo(() => {
    const monthsMap = new Map<string, string>()
    const localeCode = isAr ? 'ar-EG' : 'en-US'
    for (const d of days) {
      const ym = d.date.slice(0, 7)
      if (!monthsMap.has(ym)) {
        const label = new Intl.DateTimeFormat(localeCode, { month: 'short', year: 'numeric' }).format(
          new Date(d.date + 'T00:00:00')
        )
        monthsMap.set(ym, label)
      }
    }
    return Array.from(monthsMap.entries()).map(([key, label]) => ({ key, label }))
  }, [days, isAr])

  const visibleDays = useMemo(() => {
    if (selectedMonth === 'all') return days
    return days.filter((d) => d.date.startsWith(selectedMonth))
  }, [days, selectedMonth])

  const datesScrollRef = React.useRef<HTMLDivElement>(null)

  const scrollDates = (direction: 'prev' | 'next') => {
    if (datesScrollRef.current) {
      const forward = direction === 'next'
      const offset = 280
      if (isAr) {
        datesScrollRef.current.scrollBy({ left: forward ? -offset : offset, behavior: 'smooth' })
      } else {
        datesScrollRef.current.scrollBy({ left: forward ? offset : -offset, behavior: 'smooth' })
      }
    }
  }

  const [slots, setSlots] = useState<TimeSlot[]>([])
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [viewerExpertId, setViewerExpertId] = useState<string | null>(null)
  const [copiedProfileLink, setCopiedProfileLink] = useState(false)

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((json) => {
        if (json?.user?.expertId) {
          setViewerExpertId(String(json.user.expertId))
        }
      })
      .catch(() => {})
  }, [])
  const [selectedTime, setSelectedTime] = useState<string>('')

  // Client Details & InstaPay
  const [clientName, setClientName] = useState('')
  const [clientEmail, setClientEmail] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [receiptUrl, setReceiptUrl] = useState('')
  const [uploadingReceipt, setUploadingReceipt] = useState(false)
  const [visitorMarket, setVisitorMarket] = useState('EG')
  const isEgypt = visitorMarket === 'EG'
  const [paymentMethod, setPaymentMethod] = useState<'kashier' | 'instapay'>('kashier')
  const [exchangeRateInfo, setExchangeRateInfo] = useState<{
    rate: number
    egpAmount: number
  } | null>(null)
  const [rateLoading, setRateLoading] = useState(false)

  useEffect(() => {
    fetch('/api/geo')
      .then((res) => res.json())
      .then((data) => {
        if (data?.market) setVisitorMarket(data.market)
      })
      .catch(() => { })
  }, [])

  const [bookingLoading, setBookingLoading] = useState(false)
  const [booked, setBooked] = useState(false)
  const [bookingReference, setBookingReference] = useState('')
  const [bookingSuccessMsg, setBookingSuccessMsg] = useState('')

  // Expert reviews / feedbacks
  const [expertReviews, setExpertReviews] = useState<any[]>([])
  const [loadingReviews, setLoadingReviews] = useState(false)

  // 0. Fetch expert profile dynamically by slug
  useEffect(() => {
    let ignore = false
    setLoadingProfile(true)
    setNotFound(false)

    fetch(`/api/experts/${slug}`)
      .then(async (res) => {
        const json = await res.json().catch(() => ({ success: false }))
        return { status: res.status, json }
      })
      .then(({ status, json }) => {
        if (!ignore) {
          if (json.success && json.data) {
            setProfile(json.data)
          } else if (status === 403 || status === 404) {
            // Explicitly blocked (suspended / pending / deleted) or not found in DB — do NOT fall back to static seed
            setNotFound(true)
          } else {
            const staticMatch = getExpertBySlug(slug)
            if (staticMatch && staticMatch.slug === slug) {
              setProfile(staticMatch)
            } else {
              setNotFound(true)
            }
          }
        }
      })
      .catch(() => {
        if (!ignore) {
          const staticMatch = getExpertBySlug(slug)
          if (staticMatch && staticMatch.slug === slug) {
            setProfile(staticMatch)
          } else {
            setNotFound(true)
          }
        }
      })
      .finally(() => {
        if (!ignore) setLoadingProfile(false)
      })

    return () => {
      ignore = true
    }
  }, [slug])

  const profileId = profile?._id || profile?.id

  // Fetch expert's verified client reviews
  useEffect(() => {
    if (!profileId || !/^[a-fA-F0-9]{24}$/.test(String(profileId))) {
      setExpertReviews([])
      return
    }
    let ignore = false
    setLoadingReviews(true)
    fetch(`/api/reviews?expertId=${profileId}&limit=30`)
      .then((res) => res.json())
      .then((json) => {
        if (!ignore && json.success && Array.isArray(json.data)) {
          setExpertReviews(json.data)
        }
      })
      .catch((err) => console.error('Failed to fetch expert reviews:', err))
      .finally(() => {
        if (!ignore) setLoadingReviews(false)
      })
    return () => {
      ignore = true
    }
  }, [profileId])

  // 1. Fetch expert's approved MVP services
  useEffect(() => {
    if (!profileId) return
    setLoadingServices(true)

    fetch(`/api/services?expertId=${profileId}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.data) && data.data.length > 0) {
          setServices(data.data)
          setServicesMeta(data.meta || { totalCount: data.data.length, pendingCount: 0, hasServices: true, hasPending: false })
          const mostBooked = data.data.find((s: ServiceItem) => s.isMostBooked) || data.data[0]
          setSelectedService(mostBooked)
        } else {
          setServices([])
          setServicesMeta(data.meta || { totalCount: 0, pendingCount: 0, hasServices: false, hasPending: false })
          setSelectedService(null)
        }
      })
      .catch(() => {
        setServices([])
        setServicesMeta(null)
        setSelectedService(null)
      })
      .finally(() => setLoadingServices(false))
  }, [profileId])

  // 2. Fetch upcoming days for this expert
  const duration = selectedService?.durationMinutes || 45

  useEffect(() => {
    if (!profileId || services.length === 0) {
      setLoadingDays(false)
      return
    }
    let ignore = false
    setLoadingDays(true)
    const serviceIdParam = selectedService?._id ? `&serviceId=${selectedService._id}` : ''
    fetch(`/api/availability?expertId=${profileId}&action=days&count=90&duration=${duration}${serviceIdParam}`)
      .then((res) => res.json())
      .then((data) => {
        if (!ignore && data.success && Array.isArray(data.days)) {
          setDays(data.days)
          const firstOpen = data.days.find((d: DayAvailability) => d.hasSlots)
          if (firstOpen) {
            setSelectedDate(firstOpen.date)
          }
        }
      })
      .catch((err) => console.error('Error fetching expert days:', err))
      .finally(() => {
        if (!ignore) setLoadingDays(false)
      })

    return () => {
      ignore = true
    }
  }, [profileId, services.length, selectedService?._id, duration])

  // 3. Fetch slots whenever selectedDate, duration, or selectedService changes
  useEffect(() => {
    if (!selectedDate || !profileId) {
      setSlots([])
      return
    }

    let ignore = false
    setLoadingSlots(true)
    setSelectedTime('')

    const serviceIdParam = selectedService?._id ? `&serviceId=${selectedService._id}` : ''
    const breakAfter = selectedService?.breakAfterMinutes || 0
    fetch(
      `/api/availability?expertId=${profileId}&action=slots&date=${selectedDate}&duration=${duration}&breakAfter=${breakAfter}${serviceIdParam}`
    )
      .then((res) => res.json())
      .then((data) => {
        if (!ignore && data.success && Array.isArray(data.slots)) {
          setSlots(data.slots)
          const firstAvailable = data.slots.find((s: TimeSlot) => s.available)
          if (firstAvailable) {
            setSelectedTime(firstAvailable.time)
          }
        }
      })
      .catch((err) => console.error('Error fetching expert slots:', err))
      .finally(() => {
        if (!ignore) setLoadingSlots(false)
      })

    return () => {
      ignore = true
    }
  }, [selectedDate, profileId, duration, selectedService?._id, selectedService?.breakAfterMinutes])

  useEffect(() => {
    if (!isEgypt) {
      setPaymentMethod('kashier')
    }
  }, [isEgypt])

  useEffect(() => {
    const currentResolvedPrice = (selectedService as any)?.resolvedPrice
    const cur = currentResolvedPrice?.currency || 'EGP'
    const amt = currentResolvedPrice?.amount || (selectedService?.pricing?.prices?.EGP ?? 0)

    if (cur !== 'EGP' && amt > 0) {
      setRateLoading(true)
      fetch(`/api/payments/kashier/rate?currency=${cur}&amount=${amt}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.success) {
            setExchangeRateInfo({
              rate: data.exchangeRate,
              egpAmount: data.chargedAmountEGP,
            })
          }
        })
        .catch(() => { })
        .finally(() => setRateLoading(false))
    } else {
      setExchangeRateInfo(null)
    }
  }, [selectedService])

  // Handle booking submission
  const handleBooking = async () => {
    if (!selectedService || !selectedDate || !selectedTime || !profile) return
    if (!clientName.trim() || !clientEmail.trim()) {
      alert(isAr ? 'يرجى إدخال الاسم بالكامل والبريد الإلكتروني' : 'Please enter your full name and email address')
      return
    }
    if (paymentMethod === 'instapay' && !receiptUrl) {
      alert(isAr ? 'يرجى رفع إيصال تحويل إنستاباي لإتمام الحجز' : 'Please upload your InstaPay transfer receipt to complete the booking')
      return
    }

    setBookingLoading(true)

    try {
      const currentResolvedPrice = (selectedService as any)?.resolvedPrice
      const currentPrice = currentResolvedPrice
        ? currentResolvedPrice.amount
        : (selectedService?.pricing?.prices?.EGP ?? 0)
      const currentCurrency = currentResolvedPrice
        ? currentResolvedPrice.currency
        : 'EGP'

      if (paymentMethod === 'kashier') {
        const res = await fetch('/api/payments/kashier/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceId: selectedService?._id !== 'default' ? selectedService?._id : undefined,
            expertId: profileId,
            clientName: clientName.trim(),
            clientEmail: clientEmail.trim(),
            clientPhone: clientPhone.trim(),
            date: selectedDate,
            time: selectedTime,
            durationMinutes: duration,
            market: visitorMarket || 'EG',
          }),
        })

        const data = await res.json()
        if (data.success && data.sessionUrl) {
          window.location.href = data.sessionUrl
          return
        } else {
          alert(data.error || (isAr ? 'تعذر إنشاء جلسة الدفع عبر كاشير' : 'Failed to initialize Kashier payment session'))
          setBookingLoading(false)
          return
        }
      }

      const res = await fetch('/api/availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expertId: profileId,
          expertSlug: slug,
          serviceId: selectedService?._id !== 'default' ? selectedService?._id : undefined,
          serviceTitle: selectedService?.title,
          date: selectedDate,
          time: selectedTime,
          clientName: clientName.trim(),
          clientEmail: clientEmail.trim(),
          clientPhone: clientPhone.trim(),
          adultsOnlyConfirmed: true,
          durationMinutes: duration,
          amount: currentPrice,
          currency: currentCurrency,
          paymentReceiptUrl: receiptUrl || undefined,
        }),
      })

      const data = await res.json()
      if (data.success) {
        setBooked(true)
        setBookingReference(data.reference || data.booking?.reference || 'BK-PROCESSED')
        setBookingSuccessMsg(
          isAr
            ? `تم تقديم طلب الحجز بنجاح لتاريخ ${formatDateLabel(selectedDate)} في تمام ${formatSlotLabel(selectedTime)}.`
            : `Your appointment request has been submitted for ${formatDateLabel(selectedDate)} at ${formatSlotLabel(selectedTime)}.`
        )
      } else {
        alert(data.error || (isAr ? 'تعذر إتمام الحجز' : 'Failed to complete booking'))
      }
    } catch {
      alert(isAr ? 'حدث خطأ أثناء إجراء الحجز' : 'An error occurred while booking.')
    } finally {
      setBookingLoading(false)
    }
  }

  if (loadingProfile) {
    return (
      <main className="min-h-screen bg-background text-foreground">
        <div className="mx-auto max-w-[1140px] px-5 sm:px-8 py-24 text-center">
          <p className="text-sm font-bold text-muted-foreground">
            {isAr ? 'جاري تحميل ملف الخبير...' : 'Loading expert profile...'}
          </p>
        </div>
      </main>
    )
  }

  if (notFound || !profile) {
    return (
      <main className="min-h-screen bg-background text-foreground">
        <div className="mx-auto max-w-[1140px] px-5 sm:px-8 py-24 text-center">
          <h1 className="text-3xl font-bold tracking-tight text-primary">
            {isAr ? 'الخبير غير متوفر' : 'Expert Not Found'}
          </h1>
          <p className="mt-2 text-xs text-muted-foreground">
            {isAr
              ? 'الملف الشخصي المطلوب غير متوفر حالياً أو قيد المراجعة.'
              : `The expert profile for "${slug}" does not exist or may still be pending review.`}
          </p>
          <div className="mt-6">
            <Link
              href="/experts"
              className="rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-primary hover:bg-accent-hover transition shadow-xs"
            >
              {isAr ? '← العودة لجميع الخبراء' : '← Back to All Experts'}
            </Link>
          </div>
        </div>
      </main>
    )
  }

  const hasApprovedServices = services.length > 0
  const hasPendingServices = Boolean(
    servicesMeta?.hasPending || (servicesMeta?.pendingCount && servicesMeta.pendingCount > 0)
  )
  const currentResolvedPrice = (selectedService as any)?.resolvedPrice
  const currentPrice = currentResolvedPrice
    ? currentResolvedPrice.amount
    : (selectedService?.pricing?.prices?.EGP ?? profile.priceNumber ?? 0)
  const currentCurrencySymbol = currentResolvedPrice
    ? (isAr ? currentResolvedPrice.symbolAr : currentResolvedPrice.symbolEn)
    : (isAr ? 'ج.م' : 'EGP')

  const completedSessionsCount = Number(
    profile?.activityStats?.sessions ?? profile?.completedSessionsCount ?? 0
  )
  const completedWorkshopsCount = Number(
    profile?.activityStats?.workshops ?? profile?.completedWorkshopsCount ?? 0
  )
  const completedWebinarsCount = Number(
    profile?.activityStats?.webinars ?? profile?.completedWebinarsCount ?? 0
  )
  const hasAnyCompletedActivity =
    completedSessionsCount > 0 || completedWorkshopsCount > 0 || completedWebinarsCount > 0

  const totalExpertReviewsCount =
    expertReviews.length > 0 ? expertReviews.length : Number(profile.reviews || 0)
  const avgExpertRating =
    expertReviews.length > 0
      ? (
        expertReviews.reduce(
          (sum, r) => sum + Number(r.expertRating || r.serviceRating || 5),
          0
        ) / expertReviews.length
      ).toFixed(1)
      : profile.rating

  return (
    <main className="min-h-screen bg-background text-foreground overflow-x-hidden">
      <div className="mx-auto max-w-[1140px] px-4 sm:px-8 pb-20 w-full">
        <div className="py-8 w-full min-w-0">
          <Link
            href={localeHref('/experts')}
            className="inline-flex items-center text-xs font-bold text-primary hover:underline"
          >
            {isAr ? '← العودة لدليل الخبراء' : '← Back to directory'}
          </Link>

          {profile.status && profile.status !== 'approved' && (
            <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
              {profile.status === 'suspended'
                ? isAr
                  ? 'هذا الحساب موقوف حالياً ومخفي تماماً عن الزوار ومحركات البحث وخدمات السوق. تظهر لك هذه الصفحة لأنك مسجل كمسؤول أو صاحب الحساب.'
                  : 'This expert is currently SUSPENDED and completely hidden from public visitors, search, and service catalogs. You are seeing a private preview because you are logged in as an admin or the profile owner.'
                : isAr
                  ? `حالة الملف الشخصي الحالية: ${profile.status} (مخفي عن الزوار).`
                  : `Profile status is "${profile.status}" (hidden from public visitors).`}
            </div>
          )}

          <section className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px] w-full min-w-0">
            {/* Left Column: Expert Details & Services */}
            <div className="min-w-0 w-full space-y-8">
              {/* Expert Hero Profile */}
              <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
                <div className="relative size-28 sm:size-32 shrink-0 overflow-hidden rounded-[24px] bg-secondary border border-border">
                  <Image
                    src={profile.image || profile.avatarUrl || '/experts/layla.png'}
                    alt={`${profile.name} portrait`}
                    fill
                    sizes="128px"
                    className="object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-secondary border border-accent/40 px-2.5 py-0.5 text-[10px] font-bold text-primary">
                      {isAr ? 'خبير معتمد • منصة موثوقة' : 'Vetted expert • Marketplace'}
                    </span>
                    <span className="text-xs font-semibold text-muted-foreground">{profile.location}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof window === 'undefined') return
                        const profileSlug = profile.slug || slug
                        const isOwningExpert = Boolean(
                          viewerExpertId && profileId && viewerExpertId === String(profileId),
                        )
                        const shareUrl = isOwningExpert
                          ? buildExpertReferralUrl({
                              origin: window.location.origin,
                              path: `/experts/${profileSlug}`,
                              expertSlugOrId: profileSlug,
                            })
                          : `${window.location.origin}/experts/${profileSlug}`
                        navigator.clipboard.writeText(shareUrl)
                        setCopiedProfileLink(true)
                        setTimeout(() => setCopiedProfileLink(false), 2500)
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-0.5 text-[10px] font-bold text-primary hover:border-primary transition"
                    >
                      {copiedProfileLink ? <Check size={11} /> : <Share2 size={11} />}
                      <span>
                        {copiedProfileLink
                          ? isAr
                            ? 'تم النسخ!'
                            : 'Copied!'
                          : isAr
                            ? 'مشاركة الملف'
                            : 'Share Profile'}
                      </span>
                    </button>
                  </div>
                  <h2 className="mt-2 font-body text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-primary break-words">
                    {profile.name}
                  </h2>
                  <p className="mt-1 text-base sm:text-lg font-medium text-muted-foreground break-words">
                    {profile.role}
                  </p>
                  {totalExpertReviewsCount > 0 && Number(avgExpertRating) > 0 && (
                    <a
                      href="#expert-feedback"
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
                    >
                      <span className="text-accent">★</span> {avgExpertRating}{' '}
                      <span className="font-normal text-muted-foreground">
                        ({totalExpertReviewsCount} {isAr ? 'تقييم موثق' : 'verified reviews'})
                      </span>
                    </a>
                  )}

                  {/* Completed Sessions / Workshops / Webinars Stats (Only shown when count > 0) */}
                  {hasAnyCompletedActivity && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {completedSessionsCount > 0 && (
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-3 py-1 text-xs font-bold text-emerald-900 shadow-2xs">
                          <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                          <span>
                            {completedSessionsCount}{' '}
                            {isAr
                              ? completedSessionsCount === 1
                                ? 'جلسة استشارية منجزة'
                                : 'جلسات استشارية منجزة'
                              : completedSessionsCount === 1
                                ? 'Session Made'
                                : 'Sessions Made'}
                          </span>
                        </div>
                      )}
                      {completedWorkshopsCount > 0 && (
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-accent/50 bg-secondary px-3 py-1 text-xs font-bold text-primary shadow-2xs">
                          <Users size={13} className="text-primary shrink-0" />
                          <span>
                            {completedWorkshopsCount}{' '}
                            {isAr
                              ? completedWorkshopsCount === 1
                                ? 'ورشة عمل منجزة'
                                : 'ورش عمل منجزة'
                              : completedWorkshopsCount === 1
                                ? 'Workshop Made'
                                : 'Workshops Made'}
                          </span>
                        </div>
                      )}
                      {completedWebinarsCount > 0 && (
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-surface px-3 py-1 text-xs font-bold text-primary shadow-2xs">
                          <Video size={13} className="text-primary shrink-0" />
                          <span>
                            {completedWebinarsCount}{' '}
                            {isAr
                              ? completedWebinarsCount === 1
                                ? 'ندوة مباشرة منجزة'
                                : 'ندوات مباشرة منجزة'
                              : completedWebinarsCount === 1
                                ? 'Webinar Made'
                                : 'Webinars Made'}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* About Description */}
                  {(profile.about || profile.bio) && (
                    <p className="mt-4 text-sm sm:text-base leading-relaxed text-muted-foreground break-words max-w-2xl">
                      {profile.about || profile.bio}
                    </p>
                  )}

                  {/* Specialty Tags */}
                  {profile.tags && profile.tags.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {(profile.tags || []).map((tag: string) => (
                        <span
                          key={tag}
                          className="rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-bold text-muted-foreground"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Approved MVP Consultations, Workshops & Webinars Offered */}
              <div className="border-t border-border pt-8 min-w-0 w-full">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold tracking-tight text-primary">
                    {isAr ? 'الاستشارات وورش العمل والندوات المعتمدة' : 'Approved Consultations, Workshops & Webinars'}
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    {isAr ? 'جلسات موثقة' : 'Verified Sessions'}
                  </span>
                </div>

                {loadingServices ? (
                  <p className="mt-4 text-xs text-muted-foreground">
                    {isAr ? 'جاري تحميل الجلسات...' : 'Loading offerings...'}
                  </p>
                ) : services.length === 0 ? (
                  hasPendingServices ? (
                    <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/60 p-6 text-xs text-amber-950 shadow-2xs">
                      <div className="flex items-center gap-2 font-bold mb-1.5 text-amber-900">
                        <Clock size={16} className="text-amber-600 shrink-0" />
                        <span>{isAr ? 'جلسات الخبير قيد المراجعة والاعتماد' : 'Offerings Currently Under Admin Review'}</span>
                      </div>
                      <p className="text-muted-foreground leading-relaxed">
                        {isAr
                          ? 'تم تقديم جلسات وعروض هذا الخبير وهي قيد المراجعة حالياً من قبل إدارة المنصة للتأكد من مطابقتها للمعايير، وستتاح للحجز فور اعتمادها.'
                          : "This expert's sessions have been submitted and are currently being reviewed by platform administrators. They will be available for booking once approved."}
                      </p>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-2xl border border-dashed border-border bg-surface p-6 text-xs text-muted-foreground shadow-2xs">
                      <div className="flex items-center gap-2 font-bold text-primary mb-1.5">
                        <AlertCircle size={16} className="text-muted-foreground shrink-0" />
                        <span>{isAr ? 'لم يقم الخبير بإضافة أي خدمات بعد' : 'No Services Added Yet'}</span>
                      </div>
                      <p className="leading-relaxed">
                        {isAr
                          ? 'لم يقم هذا الخبير بنشر أي خدمات أو جلسات حتى الآن. سيتم عرضها هنا فور إضافتها.'
                          : 'This expert has not published any services or sessions yet. Please check back later.'}
                      </p>
                    </div>
                  )
                ) : (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 min-w-0 w-full">
                    {services.map((s) => {
                      const isSelected = selectedService?._id === s._id
                      const bType = s.bookingType || 'APPOINTMENT'
                      const typeLabel = isAr
                        ? bType === 'WORKSHOP'
                          ? 'ورشة عمل'
                          : bType === 'WEBINAR'
                            ? 'ندوة مباشرة'
                            : 'استشارة فردية'
                        : bType === 'WORKSHOP'
                          ? 'Workshop'
                          : bType === 'WEBINAR'
                            ? 'Webinar'
                            : 'Consultation'

                      const subLabel = getSubcategoryLabel(s.categorySlug, s.subcategorySlug, isAr ? 'ar' : 'en')
                      const displayTitle = isAr ? (s.title?.ar || s.title?.en) : (s.title?.en || s.title?.ar)
                      const displayDesc = isAr ? (s.description?.ar || s.description?.en) : (s.description?.en || s.description?.ar)

                      return (
                        <div
                          key={s._id}
                          onClick={() => setSelectedService(s)}
                          className={`group cursor-pointer overflow-hidden rounded-2xl border transition min-w-0 w-full flex flex-col justify-between ${isSelected
                            ? 'border-primary bg-primary text-white shadow-md ring-2 ring-accent/60'
                            : 'border-border bg-surface text-foreground hover:border-primary'
                            }`}
                        >
                          <div>
                            {/* Service Thumbnail Header */}
                            <div className="relative h-36 w-full overflow-hidden bg-gradient-to-br from-[#101F49] via-[#1c3575] to-[#2855C5]">
                              {s.thumbnailUrl ? (
                                <img
                                  src={s.thumbnailUrl}
                                  alt={displayTitle}
                                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                                />
                              ) : (
                                <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
                                  <span className="rounded-xl border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[#F8C15C] backdrop-blur-xs">
                                    {typeLabel}
                                  </span>
                                </div>
                              )}
                              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />

                              {/* Floating Badges Top */}
                              <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1.5 flex-wrap">
                                <div className="flex items-center gap-1 flex-wrap">
                                  <span className="inline-block rounded-full bg-white/95 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-primary shadow-xs">
                                    {typeLabel}
                                  </span>
                                  {subLabel && (
                                    <span className="inline-block rounded-full bg-accent/95 px-2 py-0.5 text-[9px] font-bold text-primary shadow-xs">
                                      {subLabel}
                                    </span>
                                  )}
                                </div>
                                {Number(s.reviewsCount) > 0 && Number(s.rating) > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-black/65 backdrop-blur-xs border border-white/15 px-2 py-0.5 text-[10px] font-bold text-white shadow-xs">
                                    <Star size={10} fill="currentColor" className="text-[#F8C15C]" />
                                    {Number(s.rating).toFixed(1)}
                                    <span className="text-white/75">({s.reviewsCount})</span>
                                  </span>
                                )}
                              </div>

                              {/* Price Pill Bottom Right */}
                              <div className="absolute bottom-2.5 right-2.5 left-2.5 flex items-end justify-between gap-2">
                                <span className="rounded-full bg-black/55 backdrop-blur-xs border border-white/15 px-2 py-0.5 text-[10px] font-bold text-white">
                                  {isAr ? `${s.durationMinutes} دقيقة` : `${s.durationMinutes} min`}
                                </span>
                                <span className="rounded-xl bg-white/95 backdrop-blur-xs px-2.5 py-1 text-xs font-black text-primary whitespace-nowrap shadow-xs">
                                  {(() => {
                                    const sRes = (s as any).resolvedPrice
                                    const itemPrice = sRes ? sRes.amount : (s.pricing?.prices?.EGP ?? profile.priceNumber)
                                    const itemSymbol = sRes ? (isAr ? sRes.symbolAr : sRes.symbolEn) : (isAr ? 'ج.م' : 'EGP')
                                    return `${itemPrice} ${itemSymbol}`
                                  })()}
                                </span>
                              </div>
                            </div>

                            {/* Card Body */}
                            <div className="p-4 pb-0">
                              <h3 className="text-sm font-bold leading-snug break-words">
                                {displayTitle}
                              </h3>
                              {displayDesc && (
                                <p
                                  className={`mt-1.5 text-xs line-clamp-2 leading-relaxed break-words ${isSelected ? 'text-white/80' : 'text-muted-foreground'
                                    }`}
                                >
                                  {displayDesc}
                                </p>
                              )}
                            </div>
                          </div>
                          <div
                            className={`p-4 pt-2.5 mt-3 border-t text-[10px] font-semibold flex items-center justify-between ${isSelected ? 'border-white/15 text-white/60' : 'border-border text-muted-foreground'
                              }`}
                          >
                            <span>
                              {isAr ? `المدة: ${s.durationMinutes} دقيقة` : `Duration: ${s.durationMinutes} min`}
                            </span>
                            <Link
                              href={localeHref(`/services/${s.slug || s._id}`)}
                              onClick={(e) => e.stopPropagation()}
                              className={`hover:underline font-bold ${isSelected ? 'text-accent' : 'text-primary'
                                }`}
                            >
                              {isAr ? 'التفاصيل ↗' : 'Details ↗'}
                            </Link>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Live Booking & InstaPay Widget */}
            <aside className="h-fit rounded-[32px] bg-primary p-5 sm:p-6 text-white shadow-xl min-w-0 w-full overflow-hidden">
              {hasApprovedServices && selectedService ? (
                <div className="flex items-baseline justify-between border-b border-white/10 pb-4">
                  <div>
                    <span className="text-3xl font-semibold tracking-tight">
                      {currentPrice} {currentCurrencySymbol}
                    </span>
                    <span className="ms-2 text-xs text-white/70">
                      {isAr ? `/ جلسة ${duration} دقيقة` : `/ ${duration} min session`}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div>
                    <span className="text-lg font-bold tracking-tight text-white">
                      {hasPendingServices
                        ? (isAr ? 'الخدمات قيد المراجعة' : 'Services Under Review')
                        : (isAr ? 'لا توجد خدمات متاحة' : 'No Services Available')}
                    </span>
                  </div>
                  <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-accent">
                    {isAr ? 'الحجز غير متاح' : 'Booking Unavailable'}
                  </span>
                </div>
              )}

              {booked ? (
                <div className="mt-6 rounded-2xl bg-emerald-900/60 border border-emerald-500/40 p-5 text-center space-y-3">
                  <span className="text-2xl">✓</span>
                  <h3 className="text-base font-bold text-emerald-300">
                    {isAr ? 'تم استلام طلب الموعد' : 'Appointment Requested'}
                  </h3>
                  <p className="text-xs text-white/90 leading-5">{bookingSuccessMsg}</p>
                  <div className="rounded-xl bg-black/30 p-2.5 font-mono text-xs font-bold text-emerald-200">
                    {isAr ? 'رقم الحجز:' : 'Booking Reference:'} {bookingReference}
                  </div>
                  <p className="text-[11px] text-white/70">
                    {isAr
                      ? 'تم استلام إيصال إنستاباي بنجاح. سيقوم فريقنا بالتحقق من التحويل وتأكيد الموعد على تقويمك.'
                      : 'Your InstaPay receipt has been submitted. Our team will verify the transfer and confirm your calendar appointment.'}
                  </p>
                </div>
              ) : services.length === 0 ? (
                hasPendingServices ? (
                  <div className="mt-6 rounded-2xl bg-white/5 border border-white/10 p-6 text-center space-y-3">
                    <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-amber-500/20 text-amber-300">
                      <Clock size={24} />
                    </div>
                    <h3 className="text-base font-bold text-white">
                      {isAr ? 'الخدمات قيد المراجعة والاعتماد' : 'Services Under Admin Review'}
                    </h3>
                    <p className="text-xs text-white/75 leading-relaxed">
                      {isAr
                        ? 'يقوم فريق الإدارة بمراجعة خدمات هذا الخبير حالياً. ستظهر الأسعار والجلسات ومواعيد الحجز هنا فور اعتمادها.'
                        : "This expert's offerings are currently being reviewed by platform administrators. Pricing, sessions, and booking availability will appear here once approved."}
                    </p>
                  </div>
                ) : (
                  <div className="mt-6 rounded-2xl bg-white/5 border border-white/10 p-6 text-center space-y-3">
                    <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-white/10 text-white/70">
                      <AlertCircle size={24} />
                    </div>
                    <h3 className="text-base font-bold text-white">
                      {isAr ? 'لم يقم الخبير بإضافة خدمات بعد' : 'No Services Added Yet'}
                    </h3>
                    <p className="text-xs text-white/75 leading-relaxed">
                      {isAr
                        ? 'لم يقم هذا الخبير بنشر أي خدمات أو جلسات استشارية حتى الآن. يرجى معاودة الزيارة لاحقاً.'
                        : 'This expert has not published any services or sessions yet. Please check back later.'}
                    </p>
                  </div>
                )
              ) : (
                <>
                  {/* Step 1: Pick a Date */}
                  <div className="mt-5">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold uppercase tracking-wider text-accent">
                        {isAr ? '١. اختر التاريخ' : '1. Select Date'}
                      </label>
                      <div className="hidden sm:flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => scrollDates('prev')}
                          className="size-7 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition border border-white/10 active:scale-95"
                          title={isAr ? 'السابق' : 'Previous dates'}
                          aria-label={isAr ? 'السابق' : 'Previous dates'}
                        >
                          {isAr ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => scrollDates('next')}
                          className="size-7 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition border border-white/10 active:scale-95"
                          title={isAr ? 'التالي' : 'Next dates'}
                          aria-label={isAr ? 'التالي' : 'Next dates'}
                        >
                          {isAr ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
                        </button>
                      </div>
                    </div>
                    {loadingDays ? (
                      <p className="mt-2 text-xs text-white/60">
                        {isAr ? 'جاري فحص المواعيد...' : 'Checking calendar...'}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {availableMonths.length > 1 && (
                          <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                            <button
                              type="button"
                              onClick={() => setSelectedMonth('all')}
                              className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition shrink-0 ${selectedMonth === 'all'
                                ? 'bg-accent text-primary shadow-2xs'
                                : 'bg-white/10 text-white/80 hover:bg-white/20'
                                }`}
                            >
                              {isAr ? 'كل الشهور' : 'All'}
                            </button>
                            {availableMonths.map((m) => (
                              <button
                                key={m.key}
                                type="button"
                                onClick={() => setSelectedMonth(m.key)}
                                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition shrink-0 ${selectedMonth === m.key
                                  ? 'bg-accent text-primary shadow-2xs'
                                  : 'bg-white/10 text-white/80 hover:bg-white/20'
                                  }`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>
                        )}

                        <div ref={datesScrollRef} className="mt-1 flex gap-2 overflow-x-auto pb-2 scrollbar-none scroll-smooth">
                          {visibleDays.map((d) => {
                            const isSelected = selectedDate === d.date
                            const isClosed = !d.hasSlots
                            const localeCode = isAr ? 'ar-EG' : 'en-US'
                            const dateObj = new Date(d.date + 'T00:00:00')

                            return (
                              <button
                                key={d.date}
                                disabled={isClosed}
                                onClick={() => setSelectedDate(d.date)}
                                className={`shrink-0 rounded-2xl border px-3 py-2 text-center transition min-w-[68px] ${isSelected
                                  ? 'border-accent bg-accent text-primary shadow-xs font-bold'
                                  : isClosed
                                    ? 'border-white/10 bg-white/5 text-white/30 cursor-not-allowed'
                                    : 'border-white/15 bg-white/10 text-white hover:border-white/40'
                                  }`}
                              >
                                <span className="block text-[10px] font-bold uppercase">
                                  {new Intl.DateTimeFormat(localeCode, { weekday: 'short' }).format(dateObj)}
                                </span>
                                <span className="block text-base font-black my-0.5">
                                  {dateObj.getDate()}
                                </span>
                                <span className="block text-[10px] font-semibold uppercase opacity-90">
                                  {new Intl.DateTimeFormat(localeCode, { month: 'short' }).format(dateObj)}
                                </span>
                                {isClosed && (
                                  <span className="mt-0.5 block text-[9px] text-white/40">
                                    {isAr ? 'مغلق' : 'Closed'}
                                  </span>
                                )}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Step 2: Pick a Slot */}
                  <div className="mt-4">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold uppercase tracking-wider text-accent">
                        {isAr ? '٢. اختر التوقيت' : '2. Select Time Slot'}
                      </label>
                      {selectedDate && (
                        <span className="text-[11px] text-white/70">
                          {formatDateLabel(selectedDate)}
                        </span>
                      )}
                    </div>

                    {loadingSlots ? (
                      <p className="mt-2 text-xs text-white/60">
                        {isAr ? 'جاري تحميل المواعيد...' : 'Loading available times...'}
                      </p>
                    ) : slots.length === 0 ? (
                      <div className="mt-2 rounded-2xl border border-white/10 bg-white/5 p-4 text-center text-xs text-white/60">
                        {isAr ? 'لا توجد فترات متاحة في هذا اليوم.' : 'No open consultation slots on this date.'}
                      </div>
                    ) : (
                      <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-1.5 sm:gap-2 max-h-48 overflow-y-auto pr-1">
                        {slots.map((s) => {
                          const isSelected = selectedTime === s.time
                          return (
                            <button
                              key={s.time}
                              disabled={!s.available}
                              onClick={() => setSelectedTime(s.time)}
                              className={`rounded-xl border py-2 px-1 text-center font-mono text-[11px] sm:text-xs font-semibold transition truncate ${isSelected
                                ? 'border-accent bg-accent text-primary shadow-xs font-bold'
                                : !s.available
                                  ? 'border-white/10 bg-white/5 text-white/25 cursor-not-allowed line-through'
                                  : 'border-white/15 bg-white/10 text-white hover:border-white/40'
                                }`}
                            >
                              {formatSlotLabel(s.time)}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {/* Step 3: Client Details */}
                  <div className="mt-4 space-y-2.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-accent">
                      {isAr ? '٣. بيانات التواصل' : '3. Your Contact Details'}
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={isAr ? 'الاسم بالكامل *' : 'Full Name *'}
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs text-white placeholder-white/40 outline-none focus:border-accent"
                    />
                    <input
                      type="email"
                      required
                      placeholder={isAr ? 'البريد الإلكتروني *' : 'Email Address *'}
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs text-white placeholder-white/40 outline-none focus:border-accent"
                    />
                    <input
                      type="tel"
                      placeholder={isAr ? 'رقم الهاتف / واتساب' : 'WhatsApp / Phone Number'}
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs text-white placeholder-white/40 outline-none focus:border-accent"
                    />
                  </div>

                  {/* Step 4: Payment Method Selection */}
                  <div className="mt-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wider text-accent">
                      {isAr ? '٤. وسيلة الدفع' : '4. Payment Method'}
                    </p>

                    {/* Method Tabs for Egypt */}
                    {isEgypt ? (
                      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white/10 p-1 border border-white/15">
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('kashier')}
                          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold transition ${paymentMethod === 'kashier'
                            ? 'bg-accent text-primary shadow-xs'
                            : 'text-white/80 hover:text-white hover:bg-white/5'
                            }`}
                        >
                          <CreditCard size={14} />
                          <span>{isAr ? 'بطاقة / محفظة' : 'Card / Wallet'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('instapay')}
                          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold transition ${paymentMethod === 'instapay'
                            ? 'bg-accent text-primary shadow-xs'
                            : 'text-white/80 hover:text-white hover:bg-white/5'
                            }`}
                        >
                          <span className="font-mono text-xs font-black">⚡</span>
                          <span>{isAr ? 'إنستاباي' : 'InstaPay'}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-xs font-medium text-white/90">
                        <CreditCard size={15} className="text-accent shrink-0" />
                        <span>{isAr ? 'دفع إلكتروني فوري وآمن عبر كاشير (بطاقة بنكية)' : 'Instant secure payment via Kashier (Credit/Debit Card)'}</span>
                      </div>
                    )}

                    {/* Kashier details / exchange rate */}
                    {paymentMethod === 'kashier' && (
                      <div className="rounded-2xl border border-white/15 bg-white/5 p-4 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-white/70">{isAr ? 'المبلغ المستحق:' : 'Total Amount:'}</span>
                          <span className="font-bold text-white">
                            {currentPrice} {currentCurrencySymbol}
                          </span>
                        </div>
                        {exchangeRateInfo && !isEgypt && (
                          <div className="rounded-xl bg-white/10 p-2.5 text-[11px] text-white/90 space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-white/70">{isAr ? 'المعادل بالجنيه المصري:' : 'Approx. in EGP:'}</span>
                              <span className="font-bold text-accent">≈ {exchangeRateInfo.egpAmount.toLocaleString()} EGP</span>
                            </div>
                            <p className="text-[10px] text-white/50">
                              {isAr
                                ? `سعر الصرف البنكي المعتمد: 1 ${currentCurrencySymbol} = ${exchangeRateInfo.rate} EGP`
                                : `Bank exchange rate: 1 ${currentCurrencySymbol} = ${exchangeRateInfo.rate} EGP`}
                            </p>
                          </div>
                        )}
                        <p className="text-[11px] text-white/60 leading-relaxed">
                          {isAr
                            ? 'سيتم تحويلك لصفحة الدفع المشفرة التابعة لكاشير لإتمام العملية ببطاقتك البنكية بأمان.'
                            : 'You will be redirected to Kashier’s secure hosted checkout to complete your card payment.'}
                        </p>
                      </div>
                    )}

                    {/* InstaPay Upload (Egypt Only) */}
                    {paymentMethod === 'instapay' && (
                      <div className="rounded-2xl border border-white/15 bg-white/5 p-4 space-y-3">
                        <div className="text-xs leading-relaxed text-white/80 space-y-1">
                          <p>
                            {isAr ? (
                              <>حول مبلغ <strong>{currentPrice} {currentCurrencySymbol}</strong> لعنوان إنستاباي التالي:</>
                            ) : (
                              <>Transfer <strong>{currentPrice} {currentCurrencySymbol}</strong> to InstaPay address:</>
                            )}
                          </p>
                          <p className="rounded-lg bg-black/40 px-2.5 py-1 font-mono text-[11px] font-bold text-white selection:bg-accent text-center">
                            bokbok@instapay
                          </p>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-white/70 mb-2">
                            {isAr ? 'رفع إيصال التحويل:' : 'Upload Transfer Receipt:'}
                          </label>
                          {receiptUrl ? (
                            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={receiptUrl}
                                  alt="Receipt"
                                  className="size-10 rounded-lg object-cover border border-emerald-400/40 shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="text-[11px] font-bold text-emerald-300 truncate">
                                    {isAr ? '✓ تم إرفاق الإيصال' : '✓ Receipt attached'}
                                  </p>
                                  <p className="text-[9px] text-emerald-400/70 truncate">
                                    {isAr ? 'تم التحقق والرفع بنجاح' : 'Compressed & verified'}
                                  </p>
                                </div>
                              </div>
                              <CloudinaryUploadWidget
                                folder="bokbok/receipts"
                                fallbackType="receipt"
                                onUploadStart={() => setUploadingReceipt(true)}
                                onSuccess={(result) => {
                                  setReceiptUrl(result.url)
                                  setUploadingReceipt(false)
                                }}
                                onError={() => setUploadingReceipt(false)}
                              >
                                <button
                                  type="button"
                                  className="text-[10px] font-bold text-emerald-300 hover:text-white underline shrink-0 px-1.5 py-0.5"
                                >
                                  {isAr ? 'استبدال' : 'Replace'}
                                </button>
                              </CloudinaryUploadWidget>
                            </div>
                          ) : uploadingReceipt ? (
                            <div className="rounded-xl border border-dashed border-accent/60 bg-accent/10 p-3 text-center">
                              <div className="flex items-center justify-center gap-2">
                                <div className="size-3.5 rounded-full border-2 border-accent border-t-transparent animate-spin" />
                                <p className="text-[11px] font-bold text-accent">
                                  {isAr ? 'جاري رفع إيصال الدفع...' : 'Uploading transfer receipt...'}
                                </p>
                              </div>
                            </div>
                          ) : (
                            <CloudinaryUploadWidget
                              folder="bokbok/receipts"
                              fallbackType="receipt"
                              onUploadStart={() => setUploadingReceipt(true)}
                              onSuccess={(result) => {
                                setReceiptUrl(result.url)
                                setUploadingReceipt(false)
                              }}
                              onError={() => setUploadingReceipt(false)}
                              className="w-full"
                            >
                              <div className="group cursor-pointer rounded-xl border border-dashed border-white/25 bg-white/5 p-3 text-center transition hover:border-accent hover:bg-white/10">
                                <p className="text-xs font-bold text-white group-hover:text-accent">
                                  {isAr ? '+ رفع إيصال الدفع' : '+ Upload Receipt'}
                                </p>
                                <p className="mt-0.5 text-[10px] text-white/50">
                                  {isAr ? 'رفع فوري مع ضغط وتأمين الملف' : 'Instant Cloudinary upload with compression'}
                                </p>
                              </div>
                            </CloudinaryUploadWidget>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Submit Button */}
                  <button
                    type="button"
                    disabled={
                      !selectedDate ||
                      !selectedTime ||
                      !clientName.trim() ||
                      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail.trim()) ||
                      bookingLoading ||
                      uploadingReceipt ||
                      (paymentMethod === 'instapay' && !receiptUrl)
                    }
                    onClick={handleBooking}
                    className="mt-5 flex w-full items-center justify-center rounded-full bg-accent hover:bg-accent-hover px-5 py-3.5 text-sm font-bold text-primary shadow-xs transition disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {bookingLoading
                      ? (paymentMethod === 'kashier'
                        ? (isAr ? 'جاري الانتقال لبوابة الدفع...' : 'Redirecting to payment...')
                        : (isAr ? 'جاري إرسال الموعد...' : 'Submitting appointment...'))
                      : uploadingReceipt
                        ? (isAr ? 'جاري رفع إيصال الدفع...' : 'Uploading Receipt...')
                        : !selectedTime
                          ? (isAr ? 'اختر التاريخ والتوقيت' : 'Choose a date & time')
                          : paymentMethod === 'kashier'
                            ? (isAr ? 'الانتقال للدفع وتأكيد الحجز' : 'Proceed to Payment')
                            : !receiptUrl
                              ? (isAr ? 'يرجى إرفاق إيصال التحويل أولاً' : 'Upload Receipt to Book')
                              : (isAr ? 'حجز وتأكيد التحويل' : 'Book & Submit Receipt')}
                  </button>
                </>
              )}

              <p className="mt-4 text-center text-[11px] text-white/50">
                {isAr
                  ? 'يمكنك إعادة الجدولة أو الإلغاء حتى 12 ساعة قبل موعد الجلسة'
                  : 'Reschedule or cancel up to 12 hours before session'}
              </p>
            </aside>
          </section>

          {/* End of Page Section: Expert Feedbacks & Verified Reviews */}
          <section
            id="expert-feedback"
            className="mt-14 border-t border-border pt-10 w-full min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-primary">
                  {isAr ? 'آراء وتقييمات العملاء' : 'Client Feedback & Reviews'}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {isAr
                    ? `تقييمات موثقة من عملاء حضروا جلسات أو ورش عمل مع ${profile.name}`
                    : `Verified feedback from clients who attended sessions with ${profile.name}`}
                </p>
              </div>

              {totalExpertReviewsCount > 0 && Number(avgExpertRating) > 0 && (
                <div className="flex items-center gap-3 rounded-2xl border border-accent/40 bg-secondary/70 px-4 py-2.5 shadow-2xs">
                  <div className="flex items-center gap-1 text-amber-500">
                    <Star size={20} fill="currentColor" />
                    <span className="text-2xl font-black text-primary">{avgExpertRating}</span>
                  </div>
                  <div className="text-xs text-muted-foreground leading-tight">
                    <span className="font-bold text-primary block">
                      {isAr ? 'التقييم العام للخبير' : 'Overall Rating'}
                    </span>
                    <span>
                      {totalExpertReviewsCount}{' '}
                      {isAr
                        ? 'تقييم موثق'
                        : totalExpertReviewsCount === 1
                          ? 'verified review'
                          : 'verified reviews'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {loadingReviews ? (
              <div className="rounded-3xl border border-border bg-surface p-8 text-center text-xs text-muted-foreground">
                {isAr ? 'جاري تحميل آراء العملاء...' : 'Loading client feedback...'}
              </div>
            ) : expertReviews.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-border bg-surface p-8 text-center space-y-2 shadow-2xs">
                <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                  <Star size={20} />
                </div>
                <h3 className="text-sm font-bold text-primary">
                  {isAr ? 'لا توجد تقييمات منشورة حتى الآن' : 'No reviews published yet'}
                </h3>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  {isAr
                    ? 'ستظهر آراء وتقييمات العملاء هنا فور إتمام الجلسات المحجوزة.'
                    : 'Verified client reviews and feedback will appear here once booked sessions are completed.'}
                </p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {expertReviews.map((rev: any) => {
                  const ratingNum = Math.min(
                    5,
                    Math.max(1, Number(rev.expertRating || rev.serviceRating || 5))
                  )
                  const commentText = rev.expertReviewText || rev.serviceReviewText || ''
                  const reviewerName = rev.clientName || (isAr ? 'عميل موثق' : 'Verified Client')
                  const initial = reviewerName.trim().charAt(0).toUpperCase() || 'C'
                  const dateStr = rev.createdAt
                    ? new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    }).format(new Date(rev.createdAt))
                    : ''
                  const srvTitle = isAr
                    ? rev.serviceTitle?.ar || rev.serviceTitle?.en
                    : rev.serviceTitle?.en || rev.serviceTitle?.ar

                  return (
                    <div
                      key={rev._id}
                      className="rounded-3xl border border-border bg-surface p-5 space-y-3 shadow-2xs flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-white text-xs font-bold">
                              {initial}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-primary truncate">
                                {reviewerName}
                              </p>
                              {dateStr && (
                                <p className="text-[11px] text-muted-foreground">{dateStr}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5 text-amber-500 shrink-0">
                            {Array.from({ length: 5 }).map((_, i) => (
                              <Star
                                key={i}
                                size={13}
                                fill={i < ratingNum ? 'currentColor' : 'none'}
                                className={i < ratingNum ? 'text-amber-500' : 'text-border'}
                              />
                            ))}
                            <span className="ms-1 text-xs font-bold text-primary">
                              {ratingNum}.0
                            </span>
                          </div>
                        </div>

                        {commentText ? (
                          <p className="text-xs sm:text-sm leading-relaxed text-foreground whitespace-pre-line break-words">
                            {commentText}
                          </p>
                        ) : (
                          <p className="text-xs italic text-muted-foreground">
                            {isAr ? 'تقييم بدون تعليق نصي' : 'Rated without written comment'}
                          </p>
                        )}
                      </div>

                      {srvTitle && (
                        <div className="pt-2.5 border-t border-border/60 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span className="truncate">
                            {isAr ? 'الجلسة:' : 'Session:'}{' '}
                            {rev.serviceSlug ? (
                              <Link
                                href={localeHref(`/services/${rev.serviceSlug}`)}
                                className="font-bold text-primary hover:underline"
                              >
                                {srvTitle}
                              </Link>
                            ) : (
                              <strong className="text-primary">{srvTitle}</strong>
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  )
}
