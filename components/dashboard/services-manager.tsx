'use client'

import React, { useState, useEffect } from 'react'
import {
  CATEGORIES,
  getCategoryLabel,
  getSubcategoryLabel,
  isAllowedMvpCategory,
  isAllowedMvpSubcategory,
} from '@/lib/data/categories'
import {
  type BookingType,
  type ServiceKind,
  type DeliveryMode,
  type OfferingType,
  offeringTypeToModel,
  getOfferingType,
} from '@/lib/services/service-types'
import {
  type RefundPolicyType,
  REFUND_POLICY_OPTIONS,
  getPredefinedRefundPolicy,
  formatRefundPolicyDetails,
} from '@/lib/services/refund-policies'
import {
  buildExpertReferralUrl,
  normalizeCommissionRates,
} from '@/lib/services/commission'
import {
  type MarketCode,
  ALL_MARKET_CODES,
  GCC_MARKET_CODES,
  MARKETS,
  getServiceMarkets,
} from '@/lib/geo/markets'
import { Share2, Check, ShieldAlert, Users, Image as ImageIcon, Trash2, MapPin, ChevronUp, ChevronDown, GripVertical } from 'lucide-react'
import { CloudinaryUploadWidget } from '@/components/ui/cloudinary-upload-widget'
import { useLanguage } from '@/lib/i18n/language-context'

export interface ServiceItem {
  _id: string
  expertId: string
  title: { en: string; ar: string }
  description: { en: string; ar: string }
  thumbnailUrl?: string
  intendedAudience?: { en: string; ar: string }
  adultsOnly?: boolean
  minimumAge?: number
  slug?: string
  categorySlug?: string
  subcategorySlug?: string
  tags: string[]
  whatYouWillGet?: Array<{ en: string; ar: string } | string>
  intakeQuestions?: Array<{ id: string; question: string; type: 'string' | 'pdf' | 'image'; required?: boolean }>
  bookingType?: BookingType
  serviceKind?: ServiceKind
  deliveryMode?: DeliveryMode
  location?: {
    city: string
    address: string
    addressDescription?: string
    googleMapsUrl?: string
  }
  event?: {
    date: string
    startTime: string
    endTime: string
    timezone: string
    capacity: number
    registeredCount: number
    joinUrl?: string
    platform?: string
    eventStatus?: 'open' | 'coming_soon' | 'closed'
    registrationMode?: 'approval_required' | 'instant'
    allowWaitlist?: boolean
    sessions?: Array<{
      id: string
      title: { en: string; ar: string }
      date: string
      startTime: string
      endTime: string
      description?: { en: string; ar: string }
    }>
    cancellationPolicy?: { en: string; ar: string }
    recordingUrl?: string
  }
  durationMinutes: number
  breakAfterMinutes: number
  minNoticeHours?: number
  refundPolicy?: {
    type: RefundPolicyType
    name: string
    rules: Array<{ refundPercentage: number; minimumHoursBefore: number }>
  }
  availableMarkets?: MarketCode[]
  commissionRates?: {
    expertReferralPercent: number
    platformPercent: number
  }
  pricing: {
    baseCurrency: string
    prices: Record<string, number>
  }
  isActive: boolean
  isMostBooked: boolean
  sortOrder: number
  approvalStatus?: 'pending' | 'approved' | 'rejected'
  rejectionReason?: string
  hasPendingEdit?: boolean
  pendingEdit?: {
    thumbnailUrl?: string
    title?: { en: string; ar: string }
    description?: { en: string; ar: string }
    whatYouWillGet?: Array<{ en: string; ar: string } | string>
    submittedAt?: string
  } | null
  pendingEditRejectionReason?: string | null
  isStructuredVocationalProgramme?: boolean
  requiresLicensingReview?: boolean
  licensingReviewStatus?:
  | 'not_required'
  | 'pending_licensing_review'
  | 'licensing_approved'
  | 'licensing_rejected'
  licensingReviewReason?: string
  adminReviewNote?: string
}

interface ServicesManagerProps {
  expertId: string
  expertSlug?: string
  expertName?: string
}

export function ServicesManager({ expertId, expertSlug, expertName }: ServicesManagerProps) {
  const { isAr, dir } = useLanguage()
  const [services, setServices] = useState<ServiceItem[]>([])
  const [resolvedSlug, setResolvedSlug] = useState<string>(expertSlug || '')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingService, setEditingService] = useState<ServiceItem | null>(null)
  const [saving, setSaving] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    if (expertSlug) {
      setResolvedSlug(expertSlug)
      return
    }
    fetch('/api/dashboard/profile')
      .then((res) => res.json())
      .then((json) => {
        if (json?.data?.slug) setResolvedSlug(json.data.slug)
      })
      .catch(() => { })
  }, [expertSlug])

  const handleCopyLink = (service: ServiceItem) => {
    if (typeof window === 'undefined') return
    const identifier = service.slug || service._id
    const url = buildExpertReferralUrl({
      origin: window.location.origin,
      path: `/services/${identifier}`,
      expertSlugOrId: resolvedSlug || expertId,
    })
    navigator.clipboard.writeText(url)
    setCopiedId(service._id)
    setTimeout(() => setCopiedId(null), 2500)
  }

  // Offering Type (MVP: CONSULTATION, WORKSHOP, WEBINAR only)
  const [offeringType, setOfferingType] = useState<OfferingType>('CONSULTATION')
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('ONLINE')

  // Form states
  const [titleEn, setTitleEn] = useState('')
  const [titleAr, setTitleAr] = useState('')
  const [descEn, setDescEn] = useState('')
  const [descAr, setDescAr] = useState('')
  const [thumbnailUrl, setThumbnailUrl] = useState('')
  const [whatYouWillGet, setWhatYouWillGet] = useState<Array<{ en: string; ar: string }>>([])
  const [newTakeawayEn, setNewTakeawayEn] = useState('')
  const [newTakeawayAr, setNewTakeawayAr] = useState('')
  const [intakeQuestions, setIntakeQuestions] = useState<
    Array<{ id: string; question: string; type: 'string' | 'pdf' | 'image'; required?: boolean }>
  >([])
  const [audienceEn, setAudienceEn] = useState('Professionals, founders, and learners')
  const [audienceAr, setAudienceAr] = useState('المهنيون ورواد الأعمال والمتعلمون')
  const [adultsOnly, setAdultsOnly] = useState(true)
  const [isStructuredVocationalProgramme, setIsStructuredVocationalProgramme] = useState(false)
  const [categorySlug, setCategorySlug] = useState('marketing')
  const [subcategorySlug, setSubcategorySlug] = useState('marketing-strategy')
  const [tagsStr, setTagsStr] = useState('')

  // Appointment fields
  const [duration, setDuration] = useState(45)
  const [breakAfter, setBreakAfter] = useState(10)
  const [minNoticeHours, setMinNoticeHours] = useState(24)
  const [refundPolicyType, setRefundPolicyType] = useState<RefundPolicyType>('standard')

  // In-person location
  const [city, setCity] = useState('Cairo')
  const [address, setAddress] = useState('')
  const [addressDescription, setAddressDescription] = useState('')
  const [googleMapsUrl, setGoogleMapsUrl] = useState('')

  // Event fields (Workshop / Webinar)
  const [eventDate, setEventDate] = useState('')
  const [eventStartTime, setEventStartTime] = useState('18:00')
  const [eventEndTime, setEventEndTime] = useState('20:00')
  const [eventCapacity, setEventCapacity] = useState(25)
  const [eventJoinUrl, setEventJoinUrl] = useState('')
  const [eventPlatform, setEventPlatform] = useState('Zoom')
  const [eventStatus, setEventStatus] = useState<'open' | 'coming_soon' | 'closed'>('open')
  const [eventAllowWaitlist, setEventAllowWaitlist] = useState(true)
  const [eventSessions, setEventSessions] = useState<
    Array<{ id: string; titleEn: string; titleAr: string; date: string; startTime: string; endTime: string; descEn: string }>
  >([])
  const [eventPolicyEn, setEventPolicyEn] = useState('')
  const [eventPolicyAr, setEventPolicyAr] = useState('')
  const [eventRecordingUrl, setEventRecordingUrl] = useState('')

  // Markets & Multi-Currency Pricing
  const [selectedMarkets, setSelectedMarkets] = useState<MarketCode[]>(['EG'])
  const [marketPrices, setMarketPrices] = useState<Record<MarketCode, number>>({
    EG: 500,
    SA: 75,
    AE: 75,
    KW: 6,
    QA: 75,
    BH: 7.5,
    OM: 7.5,
    GLOBAL: 20,
  })

  const toggleMarket = (code: MarketCode) => {
    setSelectedMarkets((prev) => {
      if (prev.includes(code)) {
        if (prev.length <= 1) {
          alert(isAr ? 'يجب اختيار دولة واحدة على الأقل لتقديم الخدمة بها.' : 'You must select at least one market.')
          return prev
        }
        return prev.filter((c) => c !== code)
      } else {
        return [...prev, code]
      }
    })
  }

  const toggleAllGcc = () => {
    const allGccSelected = GCC_MARKET_CODES.every((c) => selectedMarkets.includes(c))
    if (allGccSelected) {
      const remaining = selectedMarkets.filter((c) => !GCC_MARKET_CODES.includes(c))
      setSelectedMarkets(remaining.length > 0 ? remaining : ['EG'])
    } else {
      setSelectedMarkets((prev) => Array.from(new Set([...prev, ...GCC_MARKET_CODES])))
    }
  }

  const handlePriceChange = (code: MarketCode, val: number) => {
    setMarketPrices((prev) => ({
      ...prev,
      [code]: isNaN(val) ? 0 : Math.max(0, val),
    }))
  }

  // Toggles
  const [isActive, setIsActive] = useState(true)
  const [isMostBooked, setIsMostBooked] = useState(false)
  const [categoriesList, setCategoriesList] = useState<any[]>(CATEGORIES)
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null)
  const [togglingPauseId, setTogglingPauseId] = useState<string | null>(null)
  const [pendingEditNotice, setPendingEditNotice] = useState<{
    serviceId: string
    isActive: boolean
    title: string
  } | null>(null)

  const [draggedTakeawayIndex, setDraggedTakeawayIndex] = useState<number | null>(null)

  const moveTakeaway = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1
    if (targetIndex < 0 || targetIndex >= whatYouWillGet.length) return
    const updated = [...whatYouWillGet]
    const temp = updated[index]
    updated[index] = updated[targetIndex]
    updated[targetIndex] = temp
    setWhatYouWillGet(updated)
  }

  const handleDragStartTakeaway = (index: number) => {
    setDraggedTakeawayIndex(index)
  }

  const handleDropTakeaway = (index: number) => {
    if (draggedTakeawayIndex === null || draggedTakeawayIndex === index) return
    const updated = [...whatYouWillGet]
    const [moved] = updated.splice(draggedTakeawayIndex, 1)
    updated.splice(index, 0, moved)
    setWhatYouWillGet(updated)
    setDraggedTakeawayIndex(null)
  }

  const addTakeaway = () => {
    const en = newTakeawayEn.trim()
    const ar = newTakeawayAr.trim()
    if (!en && !ar) return
    setWhatYouWillGet([...whatYouWillGet, { en: en || ar, ar: ar || en }])
    setNewTakeawayEn('')
    setNewTakeawayAr('')
  }

  const moveIntakeQuestion = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1
    if (targetIndex < 0 || targetIndex >= intakeQuestions.length) return
    const updated = [...intakeQuestions]
    const temp = updated[index]
    updated[index] = updated[targetIndex]
    updated[targetIndex] = temp
    setIntakeQuestions(updated)
  }

  const selectedCategory =
    categoriesList.find((c) => c.slug === categorySlug) || categoriesList[0] || CATEGORIES[0]

  useEffect(() => {
    fetch('/api/categories')
      .then((res) => res.json())
      .then((json) => {
        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
          const normalized = json.data.map((c: any) => ({
            ...c,
            title: c.name || c.title,
            subcategories: (c.subcategories || []).map((s: any) => ({
              ...s,
              title: s.name || s.title,
            })),
          }))
          setCategoriesList(normalized)
        }
      })
      .catch((err) => console.error('Failed to load categories from API:', err))
  }, [])

  const loadServices = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/dashboard/services?expertId=${expertId}`)
      const json = await res.json()
      if (json.success) {
        setServices(json.data)
      } else {
        setError(json.error || 'Failed to load services')
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to server')
    } finally {
      setLoading(false)
    }
  }

  const handleTogglePause = async (serviceId: string, nextActive: boolean) => {
    setTogglingPauseId(serviceId)
    try {
      const res = await fetch(`/api/dashboard/services?expertId=${expertId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: serviceId, isActive: nextActive }),
      })
      const json = await res.json()
      if (json.success) {
        setServices((prev) =>
          prev.map((s) => (s._id === serviceId ? { ...s, isActive: nextActive } : s))
        )
        setPendingEditNotice((prev) =>
          prev && prev.serviceId === serviceId ? { ...prev, isActive: nextActive } : prev
        )
      } else {
        alert(json.error || (isAr ? 'فشل تحديث حالة الخدمة' : 'Failed to update service visibility'))
      }
    } catch {
      alert(isAr ? 'حدث خطأ أثناء تحديث حالة الخدمة' : 'Error updating service visibility')
    } finally {
      setTogglingPauseId(null)
    }
  }

  const handleDirectEventStatusChange = async (
    serviceId: string,
    newStatus: 'open' | 'coming_soon' | 'closed'
  ) => {
    setUpdatingStatusId(serviceId)
    try {
      const res = await fetch(`/api/dashboard/services?expertId=${expertId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: serviceId, eventStatus: newStatus }),
      })
      const json = await res.json()
      if (json.success) {
        setServices((prev) =>
          prev.map((s) =>
            s._id === serviceId
              ? {
                ...s,
                event: s.event
                  ? { ...s.event, eventStatus: newStatus }
                  : {
                    date: '',
                    startTime: '',
                    endTime: '',
                    timezone: 'Africa/Cairo',
                    capacity: 25,
                    registeredCount: 0,
                    eventStatus: newStatus,
                  },
              }
              : s
          )
        )
      } else {
        alert(json.error || 'Failed to update event status')
      }
    } catch {
      alert('Error updating event status')
    } finally {
      setUpdatingStatusId(null)
    }
  }

  useEffect(() => {
    loadServices()
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      if (params.get('new') === '1') {
        openAddModal()
      }
    }
  }, [expertId])

  const openAddModal = () => {
    const firstCat = categoriesList[0] || CATEGORIES[0]
    setEditingService(null)
    setOfferingType('CONSULTATION')
    setDeliveryMode('ONLINE')
    setTitleEn('')
    setTitleAr('')
    setDescEn('')
    setDescAr('')
    setThumbnailUrl('')
    setWhatYouWillGet([])
    setNewTakeawayEn('')
    setNewTakeawayAr('')
    setIntakeQuestions([])
    setAudienceEn('Professionals, founders, and learners')
    setAudienceAr('المهنيون ورواد الأعمال والمتعلمون')
    setAdultsOnly(true)
    setIsStructuredVocationalProgramme(false)
    setCategorySlug(firstCat.slug)
    setSubcategorySlug(firstCat.subcategories?.[0]?.slug || '')
    setTagsStr('')
    setDuration(45)
    setBreakAfter(10)
    setMinNoticeHours(24)
    setRefundPolicyType('standard')
    setCity('Cairo')
    setAddress('')
    setAddressDescription('')
    setGoogleMapsUrl('')
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 2)
    setEventDate(tomorrow.toISOString().slice(0, 10))
    setEventStartTime('18:00')
    setEventEndTime('20:00')
    setEventCapacity(25)
    setEventJoinUrl('')
    setEventPlatform('Google Meet')
    setEventStatus('open')
    setEventAllowWaitlist(true)
    setEventSessions([])
    setEventPolicyEn('')
    setEventPolicyAr('')
    setEventRecordingUrl('')
    setSelectedMarkets(['EG'])
    setMarketPrices({
      EG: 500,
      SA: 75,
      AE: 75,
      KW: 6,
      QA: 75,
      BH: 7.5,
      OM: 7.5,
      GLOBAL: 20,
    })
    setIsActive(true)
    setIsMostBooked(false)
    setModalOpen(true)
  }

  const openEditModal = (s: ServiceItem) => {
    const firstCat = categoriesList[0] || CATEGORIES[0]
    const rawType = getOfferingType(s)
    // Professional Services (GENERAL_SERVICE) are outside the MVP; map to CONSULTATION when editing
    const safeType: OfferingType = rawType === 'GENERAL_SERVICE' ? 'CONSULTATION' : rawType
    const validCatSlug = isAllowedMvpCategory(s.categorySlug) ? s.categorySlug! : firstCat.slug
    const catObj = categoriesList.find((c) => c.slug === validCatSlug) || firstCat
    const validSubSlug = isAllowedMvpSubcategory(validCatSlug, s.subcategorySlug)
      ? s.subcategorySlug!
      : catObj.subcategories?.[0]?.slug || ''

    const draftSource = s.hasPendingEdit && s.pendingEdit ? s.pendingEdit : null
    const effectiveTitle = draftSource?.title || s.title
    const effectiveDesc = draftSource?.description || s.description
    const effectiveThumb = draftSource?.thumbnailUrl !== undefined ? draftSource.thumbnailUrl : (s.thumbnailUrl || '')
    const effectiveOutcomes = draftSource?.whatYouWillGet !== undefined ? draftSource.whatYouWillGet : s.whatYouWillGet

    setEditingService(s)
    setOfferingType(safeType)
    setDeliveryMode(s.deliveryMode || 'ONLINE')
    setTitleEn(effectiveTitle.en)
    setTitleAr(effectiveTitle.ar)
    setDescEn(effectiveDesc.en)
    setDescAr(effectiveDesc.ar)
    setThumbnailUrl(effectiveThumb)
    const normalizedTakeaways: Array<{ en: string; ar: string }> = Array.isArray(effectiveOutcomes)
      ? effectiveOutcomes
        .map((item: any) => {
          if (typeof item === 'string') return { en: item, ar: item }
          return { en: item?.en || item?.ar || '', ar: item?.ar || item?.en || '' }
        })
        .filter((t) => Boolean(t.en || t.ar))
      : []
    setWhatYouWillGet(normalizedTakeaways)
    setNewTakeawayEn('')
    setNewTakeawayAr('')
    setIntakeQuestions(Array.isArray(s.intakeQuestions) ? [...s.intakeQuestions] : [])
    setAudienceEn(s.intendedAudience?.en || 'Professionals, founders, and learners')
    setAudienceAr(s.intendedAudience?.ar || 'المهنيون ورواد الأعمال والمتعلمون')
    setAdultsOnly(s.adultsOnly !== false)
    setIsStructuredVocationalProgramme(Boolean(s.isStructuredVocationalProgramme || s.requiresLicensingReview))
    setCategorySlug(validCatSlug)
    setSubcategorySlug(validSubSlug)
    setTagsStr(s.tags?.join(', ') || '')
    setDuration(s.durationMinutes || 45)
    setBreakAfter(s.breakAfterMinutes || 10)
    setMinNoticeHours(s.minNoticeHours !== undefined ? Number(s.minNoticeHours) : 24)
    setRefundPolicyType(s.refundPolicy?.type || 'standard')
    setCity(s.location?.city || 'Cairo')
    setAddress(s.location?.address || '')
    setAddressDescription(s.location?.addressDescription || '')
    setGoogleMapsUrl(s.location?.googleMapsUrl || '')
    setEventDate(s.event?.date || '')
    setEventStartTime(s.event?.startTime || '18:00')
    setEventEndTime(s.event?.endTime || '20:00')
    setEventCapacity(s.event?.capacity || 25)
    setEventJoinUrl(s.event?.joinUrl || '')
    setEventPlatform(s.event?.platform || 'Google Meet')
    setEventStatus(s.event?.eventStatus || 'open')
    setEventAllowWaitlist(s.event?.allowWaitlist !== false)
    setEventSessions(
      Array.isArray(s.event?.sessions)
        ? s.event.sessions.map((sess, idx) => ({
          id: sess.id || `sess_${idx + 1}`,
          titleEn: sess.title?.en || '',
          titleAr: sess.title?.ar || '',
          date: sess.date || '',
          startTime: sess.startTime || '18:00',
          endTime: sess.endTime || '20:00',
          descEn: sess.description?.en || '',
        }))
        : []
    )
    setEventPolicyEn(s.event?.cancellationPolicy?.en || '')
    setEventPolicyAr(s.event?.cancellationPolicy?.ar || '')
    setEventRecordingUrl(s.event?.recordingUrl || '')
    const initialMarkets = getServiceMarkets(s)
    setSelectedMarkets(initialMarkets)
    setMarketPrices({
      EG: s.pricing?.prices?.EGP ?? 500,
      SA: s.pricing?.prices?.SAR ?? 75,
      AE: s.pricing?.prices?.AED ?? 75,
      KW: s.pricing?.prices?.KWD ?? 6,
      QA: s.pricing?.prices?.QAR ?? 75,
      BH: s.pricing?.prices?.BHD ?? 7.5,
      OM: s.pricing?.prices?.OMR ?? 7.5,
      GLOBAL: s.pricing?.prices?.USD ?? 20,
    })
    setIsActive(s.isActive)
    setIsMostBooked(s.isMostBooked)
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const resolvedTitleEn = (titleEn.trim() || titleAr.trim())
    const resolvedTitleAr = (titleAr.trim() || titleEn.trim())
    const resolvedDescEn = (descEn.trim() || descAr.trim())
    const resolvedDescAr = (descAr.trim() || descEn.trim())
    const resolvedAudienceEn = (audienceEn.trim() || audienceAr.trim())
    const resolvedAudienceAr = (audienceAr.trim() || audienceEn.trim())

    if (!resolvedTitleEn) {
      alert(isAr ? 'يرجى إدخال عنوان الخدمة.' : 'Please provide a service title.')
      return
    }
    if (!resolvedDescEn) {
      alert(isAr ? 'يرجى إدخال وصف واضح للخدمة.' : 'Please provide a clear description of the service.')
      return
    }
    if (!resolvedAudienceEn) {
      alert(isAr ? 'يرجى تحديد الجمهور المستهدف.' : 'Please specify the intended audience.')
      return
    }
    if (!refundPolicyType) {
      alert(isAr ? 'يرجى اختيار سياسة الإلغاء والاسترداد للخدمة.' : 'Please select a refund policy for this service.')
      return
    }
    if (selectedMarkets.length === 0) {
      alert(isAr ? 'يرجى اختيار دولة أو سوق واحدة على الأقل لتقديم الخدمة بها.' : 'Please select at least one market where this service is offered.')
      return
    }

    setSaving(true)
    try {
      const typeConfig = offeringTypeToModel(offeringType)

      const compiledPrices: Record<string, number> = {
        EGP: Number(marketPrices.EG ?? 0),
      }
      for (const m of selectedMarkets) {
        const cur = MARKETS[m].currency
        compiledPrices[cur] = Number(marketPrices[m] ?? MARKETS[m].defaultPrice)
      }
      if (selectedMarkets.includes('GLOBAL')) {
        compiledPrices.USD = Number(marketPrices.GLOBAL ?? 20)
      }

      const payload: any = {
        id: editingService?._id,
        bookingType: typeConfig.bookingType,
        serviceKind: typeConfig.serviceKind,
        deliveryMode,
        title: { en: resolvedTitleEn, ar: resolvedTitleAr },
        description: { en: resolvedDescEn, ar: resolvedDescAr },
        thumbnailUrl: thumbnailUrl.trim() || '',
        intendedAudience: { en: resolvedAudienceEn, ar: resolvedAudienceAr },
        adultsOnly: true,
        minimumAge: 18,
        isStructuredVocationalProgramme,
        whatYouWillGet: whatYouWillGet.filter((w) => Boolean(w.en.trim() || w.ar.trim())),
        intakeQuestions: intakeQuestions.filter((q) => Boolean(q.question.trim())),
        categorySlug,
        subcategorySlug,
        tags: tagsStr
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
        availableMarkets: selectedMarkets,
        pricing: {
          baseCurrency: 'EGP',
          prices: compiledPrices,
        },
        isActive,
        isMostBooked,
        minNoticeHours: Number(minNoticeHours),
        refundPolicy: getPredefinedRefundPolicy(refundPolicyType),
        refundPolicyType,
      }

      if (deliveryMode !== 'ONLINE') {
        payload.location = {
          city: city.trim(),
          address: address.trim(),
          ...(addressDescription.trim() ? { addressDescription: addressDescription.trim() } : {}),
          ...(googleMapsUrl.trim() ? { googleMapsUrl: googleMapsUrl.trim() } : {}),
        }
      }

      if (typeConfig.bookingType === 'APPOINTMENT') {
        payload.durationMinutes = Number(duration)
        payload.breakAfterMinutes = Number(breakAfter)
      } else {
        payload.event = {
          date: eventDate,
          startTime: eventStartTime,
          endTime: eventEndTime,
          timezone: 'Africa/Cairo',
          capacity: Number(eventCapacity),
          joinUrl: eventJoinUrl || undefined,
          platform: eventPlatform || undefined,
          eventStatus,
          registrationMode: 'approval_required',
          allowWaitlist: eventAllowWaitlist,
          ...(eventSessions.length > 0
            ? {
              sessions: eventSessions.map((sess, idx) => ({
                id: sess.id || `sess_${idx + 1}`,
                title: {
                  en: sess.titleEn.trim() || `Session ${idx + 1}`,
                  ar: sess.titleAr.trim() || sess.titleEn.trim() || `الجلسة ${idx + 1}`,
                },
                date: sess.date,
                startTime: sess.startTime,
                endTime: sess.endTime,
                ...(sess.descEn.trim()
                  ? { description: { en: sess.descEn.trim(), ar: sess.descEn.trim() } }
                  : {}),
              })),
            }
            : {}),
          ...(eventPolicyEn.trim() || eventPolicyAr.trim()
            ? {
              cancellationPolicy: {
                en: eventPolicyEn.trim() || eventPolicyAr.trim(),
                ar: eventPolicyAr.trim() || eventPolicyEn.trim(),
              },
            }
            : {}),
          ...(eventRecordingUrl.trim() ? { recordingUrl: eventRecordingUrl.trim() } : {}),
        }
      }

      const method = editingService ? 'PUT' : 'POST'
      const res = await fetch(`/api/dashboard/services?expertId=${expertId}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (json.success) {
        setModalOpen(false)
        loadServices()
        if (json.pendingEdit && json.serviceId) {
          setPendingEditNotice({
            serviceId: json.serviceId,
            isActive: json.isActive !== false,
            title: isAr ? (titleAr.trim() || titleEn.trim()) : (titleEn.trim() || titleAr.trim()),
          })
        }
      } else {
        alert(json.error || (isAr ? 'فشل حفظ الخدمة' : 'Failed to save service'))
      }
    } catch (err: any) {
      alert(err.message || 'Error saving service')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm(isAr ? 'هل أنت متأكد من حذف هذا العرض؟' : 'Are you sure you want to delete this offering?')) return
    try {
      const res = await fetch(`/api/dashboard/services?expertId=${expertId}&id=${id}`, {
        method: 'DELETE',
      })
      const json = await res.json()
      if (json.success) {
        loadServices()
      } else {
        alert(json.error || (isAr ? 'فشل حذف الخدمة' : 'Failed to delete service'))
      }
    } catch (err: any) {
      alert(err.message || (isAr ? 'حدث خطأ أثناء حذف الخدمة' : 'Error deleting service'))
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#E2E8F0] pb-5">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#101F49]">
            {isAr ? 'الاستشارات وورش العمل والندوات' : 'Consultations, Workshops & Webinars'}
          </h2>
          <p className="text-xs text-[#637084] mt-1">
            {expertName
              ? isAr
                ? `إدارة الاستشارات وورش العمل والندوات الخاصة بـ ${expertName}`
                : `Manage consultations, workshops, and webinars for ${expertName}`
              : isAr
                ? 'أنشئ وعدّل الاستشارات الفردية وورش العمل التفاعلية والندوات المباشرة (تخضع لمراجعة الإدارة قبل النشر).'
                : 'Create and configure 1-on-1 consultations, interactive workshops, or live webinars (Admin review required before publishing).'}
          </p>
        </div>
        <button
          onClick={openAddModal}
          className="inline-flex items-center justify-center rounded-full bg-[#2855C5] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#101F49]"
        >
          {isAr ? '+ إضافة عرض جديد' : '+ Add New Offering'}
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center text-xs font-semibold text-[#8b94a1]">
          {isAr ? 'جاري تحميل العروض...' : 'Loading offerings...'}
        </div>
      ) : services.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#E2E8F0] bg-white p-12 text-center">
          <p className="text-base font-bold text-[#101F49]">
            {isAr ? 'لم يتم إنشاء أي عروض بعد' : 'No offerings created yet'}
          </p>
          <p className="mt-1 text-xs text-[#637084]">
            {isAr
              ? 'أنشئ أول استشارة أو ورشة عمل أو ندوة ضمن التصنيفات المعتمدة.'
              : 'Create your first consultation, workshop, or webinar within the approved taxonomy.'}
          </p>
          <button
            onClick={openAddModal}
            className="mt-5 rounded-full bg-[#101F49] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#2855C5]"
          >
            {isAr ? 'إنشاء عرض' : 'Create Offering'}
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-3">
          {services.map((s) => {
            const kind = getOfferingType(s)
            const catLabel = getCategoryLabel(s.categorySlug, isAr ? 'ar' : 'en')
            const subLabel = getSubcategoryLabel(s.categorySlug, s.subcategorySlug, isAr ? 'ar' : 'en')
            const isValidTaxonomy =
              isAllowedMvpCategory(s.categorySlug) &&
              isAllowedMvpSubcategory(s.categorySlug, s.subcategorySlug)
            const kindLabel =
              kind === 'CONSULTATION'
                ? isAr ? 'استشارة' : 'CONSULTATION'
                : kind === 'WEBINAR'
                  ? isAr ? 'ندوة مباشرة' : 'WEBINAR'
                  : kind === 'WORKSHOP'
                    ? isAr ? 'ورشة عمل' : 'WORKSHOP'
                    : kind.replace('_', ' ')
            return (
              <div
                key={s._id}
                className={`group flex flex-col justify-between overflow-hidden rounded-3xl border bg-white shadow-sm transition hover:shadow-md ${s.isActive && s.approvalStatus === 'approved'
                  ? 'border-[#E2E8F0]'
                  : 'border-amber-300/70 bg-[#F8FAFC]'
                  }`}
              >
                <div>
                  {/* Service Thumbnail Banner */}
                  <div className="relative h-44 w-full overflow-hidden bg-gradient-to-br from-[#101F49] via-[#1b3374] to-[#2855C5]">
                    {s.thumbnailUrl ? (
                      <img
                        src={s.thumbnailUrl}
                        alt={isAr ? s.title.ar || s.title.en : s.title.en || s.title.ar}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-white/90">
                        <div className="rounded-2xl bg-white/10 p-3 backdrop-blur-xs border border-white/15 mb-2">
                          <ImageIcon size={22} className="text-[#F8C15C]" />
                        </div>
                        <span className="text-[11px] font-bold tracking-wider uppercase text-white/80">
                          {catLabel}
                        </span>
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />

                    {/* Top-left floating badges */}
                    <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-1.5">
                      <span className="rounded-full bg-white/95 backdrop-blur-xs px-2.5 py-1 text-[10px] font-black text-[#2855C5] uppercase tracking-wider shadow-xs">
                        {kindLabel}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {s.approvalStatus === 'pending' && (
                          <span className="rounded-full bg-amber-50/95 border border-amber-300 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 shadow-xs">
                            {isAr ? 'قيد المراجعة' : 'Pending Review'}
                          </span>
                        )}
                        {s.approvalStatus === 'approved' && (
                          <span className="rounded-full bg-emerald-50/95 border border-emerald-300 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 shadow-xs">
                            {s.isActive
                              ? isAr ? 'منشور' : 'Published'
                              : isAr ? 'متوقف مؤقتاً' : 'Paused'}
                          </span>
                        )}
                        {s.hasPendingEdit && (
                          <span className="rounded-full bg-amber-50/95 border border-amber-300 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 shadow-xs">
                            {isAr ? 'تعديل قيد المراجعة' : 'Edit Under Review'}
                          </span>
                        )}
                        {s.approvalStatus === 'rejected' && (
                          <span className="rounded-full bg-rose-50/95 border border-rose-300 px-2.5 py-0.5 text-[10px] font-bold text-rose-800 shadow-xs">
                            {isAr ? 'مرفوض' : 'Rejected'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Bottom overlay info on thumbnail */}
                    <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
                      <span className="rounded-full bg-black/55 backdrop-blur-xs border border-white/15 px-2.5 py-1 text-[10px] font-bold text-white">
                        {s.event
                          ? isAr
                            ? `${s.event.date} · ${s.event.capacity} مقعد`
                            : `${s.event.date} · ${s.event.capacity} seats`
                          : isAr
                            ? `${s.durationMinutes} دقيقة`
                            : `${s.durationMinutes} min`}
                      </span>
                      <div className="rounded-2xl bg-white/95 backdrop-blur-xs px-3 py-1 text-end shadow-sm">
                        <p className="text-sm font-black text-[#101F49] leading-tight">
                          {s.pricing?.prices?.EGP !== undefined
                            ? `${s.pricing.prices.EGP} ${isAr ? 'ج.م' : 'EGP'}`
                            : `${Object.values(s.pricing?.prices || {})[0] || 0}`}
                        </p>
                        <p className="text-[9px] font-semibold text-[#637084]">
                          {getServiceMarkets(s).map((m) => MARKETS[m]?.flag).join(' ')} ({getServiceMarkets(s).length}{' '}
                          {isAr
                            ? getServiceMarkets(s).length === 1 ? 'سوق' : 'أسواق'
                            : getServiceMarkets(s).length === 1 ? 'market' : 'markets'})
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-5 sm:p-6 pb-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-[#637084]">
                      <span className="rounded-md bg-[#F1F5F9] px-2 py-0.5">{catLabel}</span>
                      {subLabel && (
                        <span className="rounded-md bg-[#F8FAFC] border border-[#E2E8F0] px-2 py-0.5 text-[#101F49]">
                          {subLabel}
                        </span>
                      )}
                      <span className="rounded-md bg-sky-50 border border-sky-200 px-2 py-0.5 text-sky-800 font-bold">
                        {s.minNoticeHours === 0
                          ? isAr ? 'نفس اليوم' : 'Same Day'
                          : (s.minNoticeHours === 24 || s.minNoticeHours === undefined)
                            ? isAr ? 'إشعار 24 ساعة' : '24h Notice'
                            : isAr
                              ? `إشعار ${Math.round(s.minNoticeHours / 24)} أيام`
                              : `${Math.round(s.minNoticeHours / 24)}d Notice`}
                      </span>
                      {(() => {
                        const pol = formatRefundPolicyDetails(s.refundPolicy, isAr ? 'ar' : 'en')
                        const comm = normalizeCommissionRates(s.commissionRates)
                        return (
                          <>
                            <span
                              className="rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-indigo-800 font-bold"
                              title={pol.description}
                            >
                              {pol.name}
                            </span>
                            <span
                              className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-emerald-800 font-bold"
                              title={
                                isAr
                                  ? `عمولة رابطك الشخصي: ${comm.expertReferralPercent}% (لمدة 30 يوم) · عمولة المنصة: ${comm.platformPercent}%`
                                  : `Direct referral link fee: ${comm.expertReferralPercent}% (30-day window) · Marketplace fee: ${comm.platformPercent}%`
                              }
                            >
                              {isAr
                                ? `${comm.expertReferralPercent}% رابطك · ${comm.platformPercent}% المنصة`
                                : `${comm.expertReferralPercent}% Ref Link · ${comm.platformPercent}% Marketplace`}
                            </span>
                          </>
                        )
                      })()}
                      {s.requiresLicensingReview && (
                        <span className="rounded-full bg-purple-50 border border-purple-300 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                          {s.licensingReviewStatus === 'licensing_approved'
                            ? isAr ? 'الترخيص معتمد' : 'Licensing Cleared'
                            : s.licensingReviewStatus === 'licensing_rejected'
                              ? isAr ? 'الترخيص مرفوض' : 'Licensing Rejected'
                              : isAr ? 'يتطلب مراجعة ترخيص' : 'Separate Licensing Review Required'}
                        </span>
                      )}
                      {!isValidTaxonomy && (
                        <span className="rounded-full bg-red-50 border border-red-300 px-2 py-0.5 text-[10px] font-bold text-red-700">
                          {isAr ? 'يحتاج ربط تصنيف' : 'Needs Category Mapping'}
                        </span>
                      )}
                    </div>

                    <h3 className="mt-3 text-base font-bold text-[#101F49] leading-snug">
                      {isAr ? s.title.ar || s.title.en : s.title.en || s.title.ar}
                    </h3>

                    {(isAr ? s.description?.ar || s.description?.en : s.description?.en || s.description?.ar) && (
                      <p className="mt-2.5 text-xs leading-5 text-[#637084] line-clamp-2">
                        {isAr ? s.description?.ar || s.description?.en : s.description?.en || s.description?.ar}
                      </p>
                    )}

                    {(isAr ? s.intendedAudience?.ar || s.intendedAudience?.en : s.intendedAudience?.en || s.intendedAudience?.ar) && (
                      <p className="mt-2 flex items-center gap-1 text-[11px] text-[#637084]">
                        <Users size={12} className="text-[#2855C5]" />
                        <span>
                          {isAr ? 'الجمهور المستهدف:' : 'Audience:'}{' '}
                          <strong>
                            {isAr ? s.intendedAudience?.ar || s.intendedAudience?.en : s.intendedAudience?.en || s.intendedAudience?.ar}
                          </strong>
                        </span>
                      </p>
                    )}

                    {/* Direct Event Status Quick Control (No modal or submission required) */}
                    {Boolean(s.event || kind === 'WORKSHOP' || kind === 'WEBINAR') && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                        <span className="text-[11px] font-bold text-[#101F49]">
                          {isAr ? 'حالة الفعالية والتسجيل:' : 'Event Registration:'}
                        </span>
                        <div className="flex items-center gap-2">
                          <select
                            value={s.event?.eventStatus || 'open'}
                            onChange={(e) =>
                              handleDirectEventStatusChange(
                                s._id,
                                e.target.value as 'open' | 'coming_soon' | 'closed'
                              )
                            }
                            disabled={updatingStatusId === s._id}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-bold outline-none cursor-pointer transition ${(s.event?.eventStatus || 'open') === 'open'
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                              : s.event?.eventStatus === 'coming_soon'
                                ? 'border-amber-300 bg-amber-50 text-amber-800'
                                : 'border-slate-300 bg-slate-100 text-slate-700'
                              }`}
                          >
                            <option value="open">{isAr ? 'مفتوح للتسجيل' : 'Open for Registration'}</option>
                            <option value="coming_soon">{isAr ? 'قريباً (إشعار عند الفتح)' : 'Coming Soon (Notify Me)'}</option>
                            <option value="closed">{isAr ? 'التسجيل مغلق' : 'Registration Closed'}</option>
                          </select>
                          {updatingStatusId === s._id && (
                            <span className="text-[10px] font-bold text-accent animate-pulse">
                              {isAr ? 'جاري الحفظ...' : 'Saving...'}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Shared Google Meet Room Link (Online Webinars & Workshops) */}
                    {(kind === 'WORKSHOP' || kind === 'WEBINAR') && s.deliveryMode !== 'IN_PERSON' && (
                      <div className="mt-2.5">
                        {s.event?.joinUrl ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-bold text-emerald-900 shrink-0">
                                {isAr ? 'رابط Google Meet المشترك:' : 'Shared Google Meet:'}
                              </span>
                              <a
                                href={s.event.joinUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="font-mono text-emerald-700 underline hover:text-emerald-900 truncate"
                              >
                                {s.event.joinUrl}
                              </a>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(s.event?.joinUrl || '')
                              }}
                              className="shrink-0 rounded-lg bg-white border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100 transition"
                            >
                              {isAr ? 'نسخ' : 'Copy'}
                            </button>
                          </div>
                        ) : (
                          <p className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-[11px] text-[#637084]">

                            {s.approvalStatus === 'approved'
                              ? isAr
                                ? 'سيتم ربط رابط Google Meet المشترك بواسطة إدارة المنصة.'
                                : 'Shared Google Meet link pending platform sync.'
                              : isAr
                                ? 'سيتم إنشاء رابط Google Meet المشترك تلقائياً فور اعتماد الخدمة من الإدارة.'
                                : 'Shared Google Meet room will be automatically created once approved by admin.'}
                          </p>
                        )}
                      </div>
                    )}

                    {s.adminReviewNote && (
                      <p className="mt-2 rounded-xl bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-900">
                        <strong>{isAr ? 'ملاحظة المراجعة:' : 'Admin Review Note:'}</strong> {s.adminReviewNote}
                      </p>
                    )}

                    {s.hasPendingEdit && (
                      <p className="mt-2 rounded-xl bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-900">
                        <strong>{isAr ? 'طلب تعديل قيد المراجعة:' : 'Edit Request Under Review:'}</strong>{' '}
                        {isAr
                          ? 'تظل الخدمة ظاهرة بالبيانات المعتمدة السابقة حتى موافقة الإدارة. يمكنك إيقاف الخدمة مؤقتاً لإخفائها من السوق.'
                          : 'Your service stays live with the previous approved data until admin approves the edit. You can pause it to hide it from the market.'}
                      </p>
                    )}

                    {s.pendingEditRejectionReason && !s.hasPendingEdit && (
                      <p className="mt-2 rounded-xl bg-rose-50 border border-rose-200 p-2 text-[11px] text-rose-800">
                        <strong>{isAr ? 'ملاحظة على طلب التعديل السابق:' : 'Previous Edit Request Feedback:'}</strong>{' '}
                        {s.pendingEditRejectionReason}
                      </p>
                    )}

                    {s.rejectionReason && (
                      <p className="mt-2 rounded-xl bg-rose-50 border border-rose-200 p-2 text-[11px] text-rose-800">
                        <strong>{isAr ? 'سبب الرفض:' : 'Rejection Reason:'}</strong> {s.rejectionReason}
                      </p>
                    )}
                  </div>
                </div>

                <div className="p-5 sm:p-6 pt-4 mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9]">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleCopyLink(s)}
                      title={
                        isAr
                          ? 'ينسخ رابط الخدمة مرفقاً برمز إحالتك الخاص (?ref=) لتطبيق عمولة الإحالة المخفضة لمدة 30 يوماً'
                          : 'Copies service link with your personal ?ref= code (30-day attribution window)'
                      }
                      className="inline-flex items-center gap-1 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-1 text-[11px] font-bold text-[#101F49] hover:bg-[#101F49] hover:text-white transition"
                    >
                      {copiedId === s._id ? <Check size={12} className="text-emerald-500" /> : <Share2 size={12} />}
                      {copiedId === s._id
                        ? isAr ? 'تم نسخ رابط الإحالة!' : 'Referral Link Copied!'
                        : isAr ? 'نسخ رابط الإحالة' : 'Copy Referral Link'}
                    </button>
                    {s.isActive && s.approvalStatus === 'approved' && (
                      <a
                        href={`${isAr ? '/ar' : ''}/services/${s.slug || s._id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-bold text-sky-600 hover:text-sky-700 hover:underline"
                      >
                        {isAr ? 'عرض الصفحة ↗' : 'View Page ↗'}
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {s.approvalStatus === 'approved' && (
                      <button
                        type="button"
                        disabled={togglingPauseId === s._id}
                        onClick={() => handleTogglePause(s._id, !s.isActive)}
                        className={`rounded-full border px-3 py-1 text-xs font-bold transition disabled:opacity-50 ${s.isActive
                            ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                            : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          }`}
                      >
                        {togglingPauseId === s._id
                          ? isAr ? '...' : '...'
                          : s.isActive
                            ? isAr ? 'إيقاف مؤقت' : 'Pause'
                            : isAr ? 'إعادة النشر' : 'Resume'}
                      </button>
                    )}
                    <button
                      onClick={() => openEditModal(s)}
                      className="rounded-full border border-[#E2E8F0] bg-white px-3 py-1 text-xs font-bold text-[#101F49] hover:border-[#101F49]"
                    >
                      {isAr ? 'تعديل' : 'Edit'}
                    </button>
                    <button
                      onClick={() => handleDelete(s._id)}
                      className="rounded-full px-2.5 py-1 text-xs font-bold text-red-600 hover:bg-red-50"
                    >
                      {isAr ? 'حذف' : 'Delete'}
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal Dialog for Add / Edit */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-6 sm:p-8 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
              <div>
                <h3 className="text-lg font-bold text-[#101F49]">
                  {editingService
                    ? isAr ? 'تعديل الجلسة / العرض' : 'Edit Offering'
                    : isAr ? 'إنشاء جلسة / عرض جديد' : 'Create New Offering'}
                </h3>
                <p className="text-[11px] text-[#637084]">
                  {editingService
                    ? isAr
                      ? 'تعديل صورة الغلاف أو العنوان أو الوصف أو المخرجات فقط يتطلب مراجعة الإدارة؛ باقي التعديلات تُحفظ وتُطبّق تلقائياً.'
                      : 'Only changes to Thumbnail, Title, Description, or What You Will Get require admin review; all other updates apply immediately.'
                    : isAr
                      ? 'تخضع العروض الجديدة لمراجعة الإدارة قبل النشر.'
                      : 'New offers require admin review before publication.'}
                </p>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="size-8 rounded-full bg-[#F1F5F9] text-xs font-bold text-[#637084] hover:bg-[#E2E8F0]"
              >
                ✕
              </button>
            </div>

            {/* Platform Scope & Exclusions Notice */}
            <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-[11px] text-amber-950 space-y-1">
              <p className="font-bold flex items-center gap-1.5 text-amber-900">
                <ShieldAlert size={14} className="shrink-0" />
                {isAr ? 'إرشادات وضوابط العروض على المنصة:' : 'Platform Offer Guidelines:'}
              </p>
              <p>
                {isAr ? (
                  <>• <strong>الصيغ المسموحة:</strong> الاستشارات وورش العمل والندوات المباشرة فقط.</>
                ) : (
                  <>• <strong>Allowed Formats:</strong> Consultations, Workshops, and Webinars only.</>
                )}
              </p>
              <p>
                {isAr ? (
                  <>• <strong>الخدمات المستبعدة في جميع الأقسام:</strong> الخطط الطبية/التغذية/اللياقة، العلاج النفسي، الاستشارات القانونية/الضريبية/التدقيق/الاستثمار، الاعتمادات الهندسية، ضمانات التوظيف أو التأشيرات أو الدخل، حجوزات السفر، اختبار الاختراق أو الوصول لبيانات حية، الدروس الخصوصية المدرسية أو خدمات الأطفال، الادعاءات غير الموثقة بالاعتماد، والأنشطة الخطرة.</>
                ) : (
                  <>• <strong>Excluded Across All Categories:</strong> Medical/nutrition/fitness plans, mental health/therapy, legal/tax/auditing/investment advice, engineering/architectural approvals, recruitment/visa/job or income guarantees, travel booking/guiding, penetration testing/live client data access, school tutoring/exam prep/ghostwriting/children&apos;s services, unverified accreditation claims, and hazardous activities.</>
                )}
              </p>
              <p>
                {isAr
                  ? '• تسمية العرض «استشارة» أو «ورشة عمل» أو «ندوة» لا تعفيه من متطلبات الترخيص.'
                  : '• Calling an offer a "consultation," "workshop," or "webinar" does not exempt it from licensing requirements.'}
              </p>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              {/* Offering Type Selector */}
              <div>
                <label className="block text-xs font-bold text-[#101F49] mb-1.5">
                  {isAr ? 'نوع العرض *' : 'Offering Format *'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    {
                      id: 'CONSULTATION',
                      label: isAr ? 'استشارة فردية' : 'Consultation',
                      hint: isAr ? 'جلسة استشارية أو مراجعة 1-على-1' : '1-on-1 advisory or review',
                    },
                    {
                      id: 'WEBINAR',
                      label: isAr ? 'ندوة مباشرة' : 'Webinar',
                      hint: isAr ? 'جلسة جماعية مباشرة عبر الإنترنت' : 'Live online masterclass',
                    },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setOfferingType(t.id as OfferingType)}
                      className={`rounded-2xl border p-3 text-start transition ${offeringType === t.id
                        ? 'border-[#2855C5] bg-[#E8EFFF] text-[#2855C5]'
                        : 'border-[#E2E8F0] bg-white text-[#101F49] hover:border-[#101F49]'
                        }`}
                    >
                      <span className="block text-xs font-bold">{t.label}</span>
                      <span className="block text-[10px] text-[#8b94a1] mt-0.5">{t.hint}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Delivery Mode (Available for Consultations, Workshops, and Webinars) */}
              <div>
                <label className="block text-xs font-bold text-[#101F49] mb-1.5">
                  {isAr ? 'طريقة تقديم الجلسة *' : 'Delivery Mode *'}
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'ONLINE', label: isAr ? 'عبر الإنترنت (مكالمة فيديو / عن بُعد)' : 'Online (Video call / remote)' },
                    { id: 'IN_PERSON', label: isAr ? 'حضورياً في مقر/عنوان' : 'In-Person' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDeliveryMode(m.id as DeliveryMode)}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${deliveryMode === m.id
                        ? 'border-[#101F49] bg-[#101F49] text-white'
                        : 'border-[#E2E8F0] bg-white text-[#637084] hover:text-[#101F49]'
                        }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* In-Person Location (Available whenever deliveryMode !== 'ONLINE') */}
              {deliveryMode !== 'ONLINE' && (
                <div className="rounded-2xl bg-[#F8FAFC] p-4 border border-[#E2E8F0] space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#101F49]">
                    <MapPin size={15} className="text-[#2855C5]" />
                    <span>{isAr ? 'بيانات الموقع والحضور الشخصي' : 'In-Person Venue & Location Details'}</span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-bold text-[#101F49]">
                      {isAr ? 'المدينة *' : 'City *'}
                      <input
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder={isAr ? 'مثال: القاهرة، الجيزة، دبي...' : 'e.g. Cairo, Giza, Dubai...'}
                        className="mt-1 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus:border-[#2855C5]"
                      />
                    </label>
                    <label className="text-xs font-bold text-[#101F49]">
                      {isAr ? 'العنوان / اسم المكان أو الشارع *' : 'Venue / Street Address *'}
                      <input
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder={isAr ? 'مثال: المعادي دجلة، شارع 214، مبنى تك هاب' : 'e.g. Maadi Degla, St 214, TechHub building'}
                        className="mt-1 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus:border-[#2855C5]"
                      />
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-bold text-[#101F49]">
                      {isAr ? 'تفاصيل العنوان وإرشادات الوصول' : 'Address Description & Directions'}
                      <input
                        value={addressDescription}
                        onChange={(e) => setAddressDescription(e.target.value)}
                        placeholder={isAr ? 'مثال: الدور الثالث، شقة 5، بجوار محطة المترو' : 'e.g. 3rd floor, suite 5, next to metro station'}
                        className="mt-1 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus:border-[#2855C5]"
                      />
                    </label>
                    <label className="text-xs font-bold text-[#101F49]">
                      {isAr ? 'رابط خرائط جوجل (Google Maps Link)' : 'Google Maps Link (URL)'}
                      <input
                        type="url"
                        value={googleMapsUrl}
                        onChange={(e) => setGoogleMapsUrl(e.target.value)}
                        placeholder="https://maps.app.goo.gl/... or https://goo.gl/maps/..."
                        className="mt-1 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus:border-[#2855C5]"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Taxonomy: Approved Category & Subcategory (No Free-Text) */}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-bold text-[#101F49]">
                  {isAr ? 'التصنيف الرئيسي المعتمد *' : 'Approved Category *'}
                  <select
                    value={categorySlug}
                    onChange={(e) => {
                      setCategorySlug(e.target.value)
                      const cat = categoriesList.find((c) => c.slug === e.target.value)
                      setSubcategorySlug(cat?.subcategories?.[0]?.slug || '')
                    }}
                    className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-xs outline-none focus:border-[#2855C5]"
                  >
                    {categoriesList.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {isAr ? (c.title?.ar || c.name?.ar || c.title?.en) : (c.title?.en || c.name?.en)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-bold text-[#101F49]">
                  {isAr ? 'التصنيف الفرعي المعتمد *' : 'Approved Subcategory *'}
                  <select
                    value={subcategorySlug}
                    onChange={(e) => setSubcategorySlug(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-xs outline-none focus:border-[#2855C5]"
                  >
                    {(selectedCategory?.subcategories || []).map((sub: any) => (
                      <option key={sub.slug} value={sub.slug}>
                        {isAr ? (sub.title?.ar || sub.name?.ar || sub.title?.en) : (sub.title?.en || sub.name?.en)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Service Title (EN & AR) */}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-bold text-[#101F49]">
                  {isAr ? 'عنوان الخدمة (بالإنجليزية) *' : 'Service Title (English) *'}
                  <input
                    required
                    dir="ltr"
                    value={titleEn}
                    onChange={(e) => setTitleEn(e.target.value)}
                    placeholder="e.g. 1-on-1 Marketing Strategy Review"
                    className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 text-xs outline-none focus:border-[#2855C5]"
                  />
                </label>
                <label className="text-xs font-bold text-[#101F49]">
                  {isAr ? 'عنوان الخدمة (بالعربية) *' : 'Service Title (Arabic) *'}
                  <input
                    required
                    dir="rtl"
                    value={titleAr}
                    onChange={(e) => setTitleAr(e.target.value)}
                    placeholder="مثال: مراجعة فردية لاستراتيجية التسويق"
                    className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 text-xs outline-none focus:border-[#2855C5]"
                  />
                </label>
              </div>

              {/* Service Thumbnail Upload */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <label className="block text-xs font-bold text-[#101F49] ">
                      {isAr ? 'صورة غلاف الخدمة' : 'Service Card Thumbnail'}
                    </label>
                    <p className="text-[11px] text-[#637084] mt-0.5">
                      {isAr
                        ? 'ارفع صورة غلاف بنسبة 16:9 (يفضل 1280×720 بكسل) لجعل خدمتك مميزة.'
                        : 'Upload a 16:9 cover image (recommended 1280×720px) to stand out on service cards.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <CloudinaryUploadWidget
                      onSuccess={(res) => setThumbnailUrl(res.secureUrl || res.url)}
                      folder="bokbok/service_thumbnails"
                      fallbackType="service_thumbnail"
                      cropping={true}
                      croppingAspectRatio={16 / 9}
                      buttonText={
                        thumbnailUrl
                          ? isAr ? 'تغيير الصورة' : 'Change Thumbnail'
                          : isAr ? 'رفع صورة الغلاف' : 'Upload Thumbnail'
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#2855C5] px-3.5 py-2 text-[#101F49] text-xs font-bold hover:text-white shadow-xs transition hover:bg-[#101F49]"
                    />
                    {thumbnailUrl && (
                      <button
                        type="button"
                        onClick={() => setThumbnailUrl('')}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 size={13} />
                        {isAr ? 'حذف' : 'Remove'}
                      </button>
                    )}
                  </div>
                </div>

                {thumbnailUrl && (
                  <div className="mt-3 relative h-40 w-full sm:w-72 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#101F49]">
                    <img
                      src={thumbnailUrl}
                      alt="Service thumbnail preview"
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
              </div>

              {/* Clear Activity Description (EN & AR) */}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-bold text-[#101F49]">
                  {isAr ? 'وصف النشاط الفعلي للجلسة (بالإنجليزية) *' : 'Clear Description of Actual Activity (EN) *'}
                  <textarea
                    required
                    rows={3}
                    dir="ltr"
                    value={descEn}
                    onChange={(e) => setDescEn(e.target.value)}
                    placeholder="Describe the exact scope, format, and activity of this session (min 20 characters)..."
                    className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] px-3.5 py-2 text-xs outline-none focus:border-[#2855C5]"
                  />
                </label>
                <label className="text-xs font-bold text-[#101F49]">
                  {isAr ? 'وصف النشاط الفعلي للجلسة (بالعربية) *' : 'Clear Description of Actual Activity (AR) *'}
                  <textarea
                    required
                    rows={3}
                    dir="rtl"
                    value={descAr}
                    onChange={(e) => setDescAr(e.target.value)}
                    placeholder="اشرح بوضوح النشاط الفعلي ونطاق الجلسة وما سيتم تقديمه..."
                    className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] px-3.5 py-2 text-xs outline-none focus:border-[#2855C5]"
                  />
                </label>
              </div>

              {/* Intended Audience (EN & AR) */}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-bold text-[#101F49]">
                  {isAr ? 'الجمهور المستهدف (بالإنجليزية) *' : 'Intended Audience (English) *'}
                  <input
                    required
                    dir="ltr"
                    value={audienceEn}
                    onChange={(e) => setAudienceEn(e.target.value)}
                    placeholder="e.g. Startup founders and marketing managers"
                    className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 text-xs outline-none focus:border-[#2855C5]"
                  />
                </label>
                <label className="text-xs font-bold text-[#101F49]">
                  {isAr ? 'الجمهور المستهدف (بالعربية) *' : 'Intended Audience (Arabic) *'}
                  <input
                    required
                    dir="rtl"
                    value={audienceAr}
                    onChange={(e) => setAudienceAr(e.target.value)}
                    placeholder="مثال: رواد الأعمال ومديرو التسويق"
                    className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 text-xs outline-none focus:border-[#2855C5]"
                  />
                </label>
              </div>

              {/* What You Will Get / Key Deliverables & Outcomes (EN & AR) */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-[#101F49]">
                    {isAr ? 'ماذا ستستفيد / المخرجات (بالعربية والإنجليزية)' : 'What You Will Get / Outcomes (EN & AR)'}
                  </label>
                  <p className="text-[11px] text-[#637084] mt-0.5">
                    {isAr
                      ? 'أضف نقاطاً بالمخرجات والأدوات والمهارات باللغتين (يمكنك إعادة ترتيب النقاط بالأسهم أو السحب):'
                      : 'Add bullet points highlighting tangible takeaways, documents, or skills in both languages (reorderable via arrows or dragging):'}
                  </p>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={newTakeawayEn}
                    onChange={(e) => setNewTakeawayEn(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        addTakeaway()
                      }
                    }}
                    placeholder="EN: e.g. 30-Day execution roadmap, customized checklist..."
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs outline-none focus:border-[#2855C5]"
                  />
                  <input
                    type="text"
                    dir="rtl"
                    value={newTakeawayAr}
                    onChange={(e) => setNewTakeawayAr(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        addTakeaway()
                      }
                    }}
                    placeholder="AR: مثال: خطة عمل تنفيذية لـ 30 يوماً، قائمة تدقيق مخصصة..."
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs outline-none focus:border-[#2855C5]"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={addTakeaway}
                    disabled={!newTakeawayEn.trim() && !newTakeawayAr.trim()}
                    className="rounded-xl bg-[#2855C5] px-4 py-2 text-xs font-bold text-white hover:bg-[#101F49] disabled:opacity-40 disabled:cursor-not-allowed transition"
                  >
                    {isAr ? '+ إضافة نقطة' : '+ Add Point'}
                  </button>
                </div>

                {whatYouWillGet.length > 0 && (
                  <ul className="space-y-2 pt-1">
                    {whatYouWillGet.map((item, idx) => (
                      <li
                        key={idx}
                        draggable
                        onDragStart={() => handleDragStartTakeaway(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleDropTakeaway(idx)}
                        className={`flex items-center justify-between gap-2.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5 text-xs text-[#101F49] shadow-2xs transition ${draggedTakeawayIndex === idx ? 'opacity-40 border-dashed border-[#2855C5]' : ''
                          }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span
                            className="text-[#8b94a1] hover:text-[#101F49] cursor-grab active:cursor-grabbing shrink-0"
                            title={isAr ? 'اسحب لإعادة الترتيب' : 'Drag to reorder'}
                          >
                            <GripVertical size={14} />
                          </span>
                          <span className="flex size-5 items-center justify-center rounded-full bg-[#E8EFFF] text-[10px] font-bold text-[#2855C5] shrink-0">
                            {idx + 1}
                          </span>
                          <div className="flex flex-col gap-1 min-w-0 flex-1">
                            <div className="flex items-start gap-1.5" dir="ltr">
                              <span className="text-[9px] uppercase font-bold text-[#2855C5] bg-[#E8EFFF] px-1 py-0.2 rounded shrink-0 mt-0.5">
                                EN
                              </span>
                              <span className="break-words font-medium text-[#101F49]">{item.en || item.ar}</span>
                            </div>
                            <div className="flex items-start gap-1.5" dir="rtl">
                              <span className="text-[9px] uppercase font-bold text-emerald-700 bg-emerald-50 px-1 py-0.2 rounded shrink-0 mt-0.5">
                                AR
                              </span>
                              <span className="break-words font-medium text-[#3b4554]">{item.ar || item.en}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveTakeaway(idx, 'up')}
                            className="size-6 rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] flex items-center justify-center text-[#101F49] hover:bg-[#E2E8F0] disabled:opacity-30 disabled:cursor-not-allowed transition"
                            title={isAr ? 'تحريك للأعلى' : 'Move up'}
                          >
                            <ChevronUp size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === whatYouWillGet.length - 1}
                            onClick={() => moveTakeaway(idx, 'down')}
                            className="size-6 rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] flex items-center justify-center text-[#101F49] hover:bg-[#E2E8F0] disabled:opacity-30 disabled:cursor-not-allowed transition"
                            title={isAr ? 'تحريك للأسفل' : 'Move down'}
                          >
                            <ChevronDown size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setWhatYouWillGet(whatYouWillGet.filter((_, i) => i !== idx))}
                            className="size-6 rounded-lg border border-rose-100 bg-rose-50 text-rose-600 hover:bg-rose-100 flex items-center justify-center text-xs font-bold ms-1 transition"
                            title={isAr ? 'حذف النقطة' : 'Remove item'}
                          >
                            ✕
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* CONDITIONAL: Appointment vs Workshop/Webinar Fields */}
              {offeringType === 'CONSULTATION' ? (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-xs font-bold text-[#101F49]">
                      {isAr ? 'مدة الاستشارة (بالدقائق)' : 'Consultation Duration (Minutes)'}
                      <input
                        type="number"
                        min={15}
                        max={480}
                        step={5}
                        value={duration}
                        onChange={(e) => setDuration(Number(e.target.value))}
                        className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 text-xs outline-none focus:border-[#2855C5]"
                      />
                    </label>
                    <label className="text-xs font-bold text-[#101F49]">
                      {isAr ? 'فترة الراحة بعد الجلسة (بالدقائق)' : 'Break Buffer After (Minutes)'}
                      <input
                        type="number"
                        min={0}
                        max={120}
                        step={5}
                        value={breakAfter}
                        onChange={(e) => setBreakAfter(Number(e.target.value))}
                        className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 text-xs outline-none focus:border-[#2855C5]"
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-[#F8FAFC] p-4 border border-[#E2E8F0] space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#2855C5]">
                    {isAr ? 'جدول الفعالية والسعة' : 'Event Schedule & Capacity'}
                  </p>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <label className="text-xs font-bold text-[#101F49] sm:col-span-2">
                      {isAr ? 'تاريخ الفعالية' : 'Event Date'}
                      <input
                        type="date"
                        required
                        value={eventDate}
                        onChange={(e) => setEventDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus:border-[#2855C5]"
                      />
                    </label>
                    <label className="text-xs font-bold text-[#101F49]">
                      {isAr ? 'وقت البدء' : 'Start (HH:mm)'}
                      <input
                        type="time"
                        required
                        value={eventStartTime}
                        onChange={(e) => setEventStartTime(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus:border-[#2855C5]"
                      />
                    </label>
                    <label className="text-xs font-bold text-[#101F49]">
                      {isAr ? 'وقت الانتهاء' : 'End (HH:mm)'}
                      <input
                        type="time"
                        required
                        value={eventEndTime}
                        onChange={(e) => setEventEndTime(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus:border-[#2855C5]"
                      />
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-bold text-[#101F49]">
                      {isAr ? 'السعة القصوى (عدد المقاعد)' : 'Capacity (Max Seats)'} *
                      <input
                        type="number"
                        min={1}
                        required
                        value={eventCapacity}
                        onChange={(e) => setEventCapacity(Math.max(1, Number(e.target.value)))}
                        className="mt-1 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus:border-[#2855C5]"
                      />
                    </label>
                    <label className="text-xs font-bold text-[#101F49]">
                      {isAr ? 'حالة الفعالية' : 'Event Status'}
                      <select
                        value={eventStatus}
                        onChange={(e) => setEventStatus(e.target.value as 'open' | 'coming_soon' | 'closed')}
                        className="mt-1 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus:border-[#2855C5]"
                      >
                        <option value="open">{isAr ? 'مفتوح للتسجيل' : 'Open for Registration'}</option>
                        <option value="coming_soon">{isAr ? 'قريباً (إشعار عند الفتح)' : 'Coming Soon (Notify Me)'}</option>
                        <option value="closed">{isAr ? 'التسجيل مغلق' : 'Registration Closed'}</option>
                      </select>
                    </label>
                  </div>

                  {deliveryMode === 'ONLINE' && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-[#101F49] flex items-center gap-2.5">
                      <p className="text-[11px] leading-relaxed">
                        {isAr
                          ? 'سيتم إنشاء رابط جلسة Google Meet تلقائياً بواسطة منصة بوك بوك وإرساله للمشتركين المؤكدين.'
                          : 'Google Meet room link will be automatically generated by Bok Bok and emailed to confirmed attendees.'}
                      </p>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-xs font-semibold text-[#101F49] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={eventAllowWaitlist}
                      onChange={(e) => setEventAllowWaitlist(e.target.checked)}
                      className="rounded border-[#E2E8F0]"
                    />
                    {isAr
                      ? 'تفعيل قائمة الانتظار تلقائياً عند اكتمال المقاعد'
                      : 'Enable Waitlist automatically when all seats are full'}
                  </label>

                  {/* Multi-Session Builder (Workshops) */}
                  {offeringType === 'WORKSHOP' && (
                    <div className="rounded-xl border border-[#E2E8F0] bg-white p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#101F49]">
                          Multi-Session Schedule (Optional — {eventSessions.length} sessions)
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setEventSessions((prev) => [
                              ...prev,
                              {
                                id: `sess_${Date.now()}`,
                                titleEn: `Session ${prev.length + 1}`,
                                titleAr: `الجلسة ${prev.length + 1}`,
                                date: eventDate,
                                startTime: eventStartTime,
                                endTime: eventEndTime,
                                descEn: '',
                              },
                            ])
                          }
                          className="rounded-full bg-[#101F49] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#2855C5] transition"
                        >
                          + Add Session
                        </button>
                      </div>
                      {eventSessions.map((sess, idx) => (
                        <div key={sess.id} className="rounded-xl border border-[#E2E8F0] bg-[#F1F5F9] p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-[#2855C5]">Session #{idx + 1}</span>
                            <button
                              type="button"
                              onClick={() => setEventSessions((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-[11px] font-bold text-rose-600 hover:underline"
                            >
                              Remove
                            </button>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <input
                              type="text"
                              dir="ltr"
                              value={sess.titleEn}
                              onChange={(e) =>
                                setEventSessions((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, titleEn: e.target.value } : item))
                                )
                              }
                              placeholder="Session title (EN)"
                              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs outline-none"
                            />
                            <input
                              type="text"
                              dir="rtl"
                              value={sess.titleAr}
                              onChange={(e) =>
                                setEventSessions((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, titleAr: e.target.value } : item))
                                )
                              }
                              placeholder="عنوان الجلسة (AR)"
                              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs outline-none"
                            />
                          </div>
                          <div className="grid gap-2 sm:grid-cols-3">
                            <input
                              type="date"
                              value={sess.date}
                              onChange={(e) =>
                                setEventSessions((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, date: e.target.value } : item))
                                )
                              }
                              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs outline-none"
                            />
                            <input
                              type="time"
                              value={sess.startTime}
                              onChange={(e) =>
                                setEventSessions((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, startTime: e.target.value } : item))
                                )
                              }
                              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs outline-none"
                            />
                            <input
                              type="time"
                              value={sess.endTime}
                              onChange={(e) =>
                                setEventSessions((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, endTime: e.target.value } : item))
                                )
                              }
                              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs outline-none"
                            />
                          </div>
                          <input
                            type="text"
                            value={sess.descEn}
                            onChange={(e) =>
                              setEventSessions((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, descEn: e.target.value } : item))
                              )
                            }
                            placeholder="Brief syllabus / topics covered (optional)"
                            className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Cancellation Policy (EN & AR) */}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={eventPolicyEn}
                      onChange={(e) => setEventPolicyEn(e.target.value)}
                      placeholder="Cancellation policy EN (optional)"
                      className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus:border-[#2855C5]"
                    />
                    <input
                      type="text"
                      dir="rtl"
                      value={eventPolicyAr}
                      onChange={(e) => setEventPolicyAr(e.target.value)}
                      placeholder="سياسة الإلغاء بالعربية (اختياري)"
                      className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus:border-[#2855C5]"
                    />
                  </div>
                </div>
              )}

              {/* Minimum Booking Notice Condition - Available for Consultations, Webinars, and Workshops */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2.5">
                <label className="block text-xs font-bold text-[#101F49]">
                  {offeringType === 'CONSULTATION'
                    ? isAr
                      ? 'مهلة الحجز المسبق المطلوبة *'
                      : 'Minimum Booking Notice *'
                    : isAr
                      ? 'مهلة إغلاق التسجيل المسبق للفعالية *'
                      : 'Event Registration Cutoff (Advance Notice) *'}
                </label>
                <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-[11px] text-blue-950 space-y-1.5 leading-relaxed">
                  {offeringType === 'CONSULTATION' ? (
                    isAr ? (
                      <>
                        <p>
                          <strong>إيقاف الحجز التلقائي:</strong> سيتم قفل وإخفاء أي مواعيد تقع ضمن هذه المهلة الزمنية من جدول الحجز؛ فلن يتمكن أي عميل من طلب موعد يبدأ خلال هذه المدة (مثال: عند اختيار 24 ساعة، لا يمكن للعميل حجز موعد يبدأ قبل مرور 24 ساعة من الآن).
                        </p>
                        <p>
                          <strong>الاستخدام الموصى به:</strong> يفضل وموصى به بشدة عند حاجتك لوقت مسبق لدراسة ملفات العميل، أو مراجعة أعماله ومواده، أو إرسال استبيان/أسئلة يحتاج العميل وقتاً للإجابة عليها قبل موعد الجلسة.
                        </p>
                      </>
                    ) : (
                      <>
                        <p>
                          <strong>Automatic Slot Locking:</strong> Any time slots falling within this advance notice window will be automatically locked and hidden on the booking calendar; clients cannot book any slot starting sooner than this timeframe (e.g. if set to 24 hours, clients cannot book any slot starting less than 24 hours from now).
                        </p>
                        <p>
                          <strong>Recommended Use:</strong> Strongly preferred when you require advance preparation time to study client files, review their materials/portfolio, or have the client complete an intake survey before the call.
                        </p>
                      </>
                    )
                  ) : (
                    isAr ? (
                      <>
                        <p>
                          <strong>إغلاق التسجيل التلقائي:</strong> سيتم قفل وإغلاق باب التسجيل في الفعالية تلقائياً قبل بدء موعدها بهذه المهلة المحددة (مثال: عند اختيار 24 ساعة، يُغلق التسجيل قبل 24 ساعة تماماً من توقيت بدء الويبينار أو الورشة).
                        </p>
                        <p>
                          <strong>الاستخدام الموصى به:</strong> مفيد جداً لحصر قائمة الحضور وإعداد المادة العلمية وتجهيز دعوات اللقاء قبل بدء الفعالية بوقت كافٍ دون مفاجآت تسجيل اللحظات الأخيرة.
                        </p>
                      </>
                    ) : (
                      <>
                        <p>
                          <strong>Automatic Registration Cutoff:</strong> Registration will automatically close and lock this many hours/days before the event start time (e.g. if set to 24 hours, booking closes 24 hours before the webinar begins).
                        </p>
                        <p>
                          <strong>Recommended Use:</strong> Ideal for finalizing attendee rosters, preparing worksheets or handouts, and setting up access links ahead of time without last-minute registration surprises.
                        </p>
                      </>
                    )
                  )}
                </div>
                <select
                  value={minNoticeHours}
                  onChange={(e) => setMinNoticeHours(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#101F49] outline-none focus:border-[#2855C5]"
                >
                  {isAr ? (
                    <>
                      <option value={0}>نفس اليوم (حجز متاح حتى بدء الفعالية / الجلسة)</option>
                      <option value={24}>قبل 24 ساعة (اليوم السابق) — الافتراضي (موصى به)</option>
                      <option value={48}>قبل يومين (48 ساعة)</option>
                      <option value={72}>قبل 3 أيام (72 ساعة)</option>
                      <option value={96}>قبل 4 أيام (96 ساعة)</option>
                      <option value={120}>قبل 5 أيام (120 ساعة)</option>
                      <option value={144}>قبل 6 أيام (144 ساعة)</option>
                      <option value={168}>قبل 7 أيام (أسبوع كامل)</option>
                      <option value={192}>قبل 8 أيام (192 ساعة)</option>
                      <option value={216}>قبل 9 أيام (216 ساعة)</option>
                      <option value={240}>قبل 10 أيام (240 ساعة)</option>
                      <option value={336}>قبل 14 يوماً (أسبوعان / 336 ساعة)</option>
                      <option value={504}>قبل 21 يوماً (3 أسابيع / 504 ساعات)</option>
                      <option value={720}>قبل 30 يوماً (شهر كامل / 720 ساعة)</option>
                    </>
                  ) : (
                    <>
                      <option value={0}>Same day (Booking open until start time)</option>
                      <option value={24}>24 hours in advance (The day before) — Default (Recommended)</option>
                      <option value={48}>2 days before (48 hours)</option>
                      <option value={72}>3 days before (72 hours)</option>
                      <option value={96}>4 days before (96 hours)</option>
                      <option value={120}>5 days before (120 hours)</option>
                      <option value={144}>6 days before (144 hours)</option>
                      <option value={168}>7 days before (1 week)</option>
                      <option value={192}>8 days before (192 hours)</option>
                      <option value={216}>9 days before (216 hours)</option>
                      <option value={240}>10 days before (240 hours)</option>
                      <option value={336}>14 days before (2 weeks / 336 hours)</option>
                      <option value={504}>21 days before (3 weeks / 504 hours)</option>
                      <option value={720}>30 days before (1 month / 720 hours)</option>
                    </>
                  )}
                </select>
              </div>

              {/* Required Refund Policy Selection */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                  <div>
                    <label className="block text-xs font-bold text-[#101F49]">
                      {isAr ? 'سياسة الإلغاء والاسترداد (Refund Policy) *' : 'Refund Policy *'}
                    </label>
                    <p className="text-[11px] text-[#637084] mt-0.5">
                      {isAr
                        ? 'اختر إحدى السياسات الثلاث المحددة مسبقاً. تُعرض هذه السياسة للعميل بوضوح قبل الدفع وتُحفظ كنسخة ثابتة مع الحجز.'
                        : 'Select one of the three predefined policies. Displayed to clients before payment and preserved as an immutable snapshot on each booking.'}
                    </p>
                  </div>
                  <span className="self-start sm:self-auto rounded-full bg-[#E8EFFF] px-2.5 py-0.5 text-[10px] font-bold text-[#2855C5] shrink-0">
                    {isAr ? 'مطلوب إلزامي' : 'Required'}
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  {REFUND_POLICY_OPTIONS.map((policy) => {
                    const isSelected = refundPolicyType === policy.type
                    const details = formatRefundPolicyDetails(policy, isAr ? 'ar' : 'en')
                    return (
                      <div
                        key={policy.type}
                        onClick={() => setRefundPolicyType(policy.type)}
                        className={`relative flex flex-col justify-between rounded-2xl border p-4 cursor-pointer transition text-left ${isSelected
                          ? 'border-[#2855C5] bg-white shadow-sm ring-2 ring-[#2855C5]/20'
                          : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1] hover:bg-[#F8FAFC]'
                          }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="text-xs font-bold text-[#101F49]">
                              {isAr ? policy.nameAr : policy.name}
                            </span>
                            <div
                              className={`flex size-4 items-center justify-center rounded-full border transition shrink-0 ${isSelected
                                ? 'border-[#2855C5] bg-[#2855C5] text-white'
                                : 'border-[#CBD5E1] bg-white'
                                }`}
                            >
                              {isSelected && <Check size={10} strokeWidth={3} />}
                            </div>
                          </div>

                          {policy.badgeEn && (
                            <span
                              className={`inline-block mb-2 rounded-full px-2 py-0.5 text-[9px] font-bold ${policy.type === 'standard'
                                ? 'bg-emerald-100 text-emerald-800'
                                : policy.type === 'customer_friendly'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-amber-100 text-amber-800'
                                }`}
                            >
                              {isAr ? policy.badgeAr : policy.badgeEn}
                            </span>
                          )}

                          <p className="text-[11px] leading-relaxed text-[#637084] mb-3">
                            {isAr ? policy.descriptionAr : policy.descriptionEn}
                          </p>
                        </div>

                        <div className="border-t border-[#F1F5F9] pt-2.5 space-y-1.5 text-[10px]">
                          <div className="flex items-start gap-1.5 text-emerald-700 font-semibold leading-tight">
                            <span className="mt-1 size-1.5 rounded-full bg-emerald-500 shrink-0" />
                            <span>{details.fullRefundDeadline}</span>
                          </div>
                          <div className="flex items-start gap-1.5 text-amber-700 font-semibold leading-tight">
                            <span className="mt-1 size-1.5 rounded-full bg-amber-500 shrink-0" />
                            <span>{details.partialRefundDeadline}</span>
                          </div>
                          <div className="flex items-start gap-1.5 text-rose-600 font-semibold leading-tight">
                            <span className="mt-1 size-1.5 rounded-full bg-rose-500 shrink-0" />
                            <span>{details.zeroRefundCondition}</span>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Dual Commission Structure Notice (Read-Only for Experts, Admin-Controlled) */}
              {(() => {
                const activeComm = normalizeCommissionRates(editingService?.commissionRates)
                return (
                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#101F49]">
                        {isAr ? 'نموذج عمولة المنصة والإحالة المباشرة' : 'Service Commission & Referral Structure'}
                      </span>
                      <span className="rounded-full bg-[#E8EFFF] px-2.5 py-0.5 text-[10px] font-bold text-[#2855C5]">
                        {isAr ? 'تُدار بواسطة الإدارة' : 'Managed by Admin'}
                      </span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 text-xs">
                      <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                        <p className="font-bold text-emerald-700">
                          {activeComm.expertReferralPercent}% — {isAr ? 'عبر رابط الإحالة الخاص بك' : 'Via Your Referral Link'}
                        </p>
                        <p className="text-[11px] text-[#637084] mt-0.5">
                          {isAr
                            ? 'تُطبق تلقائياً لمدة 30 يوماً عندما يزور العميل ملفك أو خدمتك عبر رابط مشاركتك.'
                            : 'Applied automatically for 30 days when clients visit via your Copy Referral Link button.'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                        <p className="font-bold text-[#101F49]">
                          {activeComm.platformPercent}% — {isAr ? 'عملاء سوق بوك بوك' : 'Bok Bok Marketplace'}
                        </p>
                        <p className="text-[11px] text-[#637084] mt-0.5">
                          {isAr
                            ? 'تُطبق فقط عندما يكتشفك العميل عبر البحث أو الأقسام أو حملات بوك بوك التسويقية.'
                            : 'Applied when Bok Bok brings you a new client via search, directory, or platform marketing.'}
                        </p>
                      </div>
                    </div>
                  </div>
                )
              })()}

              {/* Target Markets & Multi-Currency Pricing Matrix */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-[#101F49]">
                      {isAr ? 'الأسواق المستهدفة والتسعير بالعملات المحلية' : 'Target Markets & Local Pricing'}
                    </p>
                    <span className="text-[11px] font-semibold text-[#2855C5]">
                      {selectedMarkets.length} {isAr ? 'أسواق محددة' : 'selected'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#637084]">
                    {isAr
                      ? 'حدد الدول التي ترغب في تقديم هذه الخدمة فيها، وحدد السعر بالعملة المحلية لكل دولة. سيظهر خيار التسعير العالمي (بالدولار الأمريكي) للزوار من كافة الدول الأخرى خارج مصر ودول الخليج.'
                      : 'Select which countries this service is offered in and set prices in local currencies. The Global option (USD) will be shown to visitors anywhere outside Egypt and the GCC.'}
                  </p>
                </div>

                {/* 1. Egypt */}
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 shadow-2xs">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={selectedMarkets.includes('EG')}
                        onChange={() => toggleMarket('EG')}
                        className="h-4 w-4 rounded text-[#2855C5] focus:ring-[#2855C5]"
                      />
                      <span className="text-sm">🇪🇬</span>
                      <div>
                        <span className="text-xs font-bold text-[#101F49]">
                          {isAr ? 'مصر (EGP)' : 'Egypt (EGP)'}
                        </span>
                        <span className="ml-1.5 text-[10px] text-[#637084]">
                          {isAr ? 'الجنيه المصري (ج.م)' : 'Egyptian Pound'}
                        </span>
                      </div>
                    </label>

                    {selectedMarkets.includes('EG') && (
                      <div className="flex items-center gap-2 self-end sm:self-auto">
                        <span className="text-xs font-semibold text-[#637084]">
                          {isAr ? 'السعر (ج.م):' : 'Price (EGP):'}
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={marketPrices.EG}
                          onChange={(e) => handlePriceChange('EG', Number(e.target.value))}
                          className="w-28 rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs font-semibold text-[#101F49] outline-none focus:border-[#2855C5]"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. GCC Countries Section */}
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm">🌴</span>
                      <div>
                        <p className="text-xs font-bold text-[#101F49]">
                          {isAr ? 'دول الخليج العربي (GCC)' : 'GCC Countries'}
                        </p>
                        <p className="text-[10px] text-[#637084]">
                          {isAr ? 'السعودية، الإمارات، الكويت، قطر، البحرين، عمان' : 'Saudi Arabia, UAE, Kuwait, Qatar, Bahrain, Oman'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={toggleAllGcc}
                      className="rounded-lg bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-bold text-[#2855C5] hover:bg-[#DBEAFE] transition"
                    >
                      {GCC_MARKET_CODES.every((c) => selectedMarkets.includes(c))
                        ? (isAr ? 'إلغاء تحديد كل الخليج' : 'Deselect All GCC')
                        : (isAr ? 'تحديد كل دول الخليج' : 'Select All GCC')}
                    </button>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {GCC_MARKET_CODES.map((mCode) => {
                      const m = MARKETS[mCode]
                      const isSelected = selectedMarkets.includes(mCode)
                      return (
                        <div
                          key={mCode}
                          className={`rounded-lg border p-2.5 transition ${isSelected
                            ? 'border-[#2855C5]/40 bg-[#F8FAFC]'
                            : 'border-[#E2E8F0] bg-gray-50/60 opacity-70'
                            }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-1.5 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleMarket(mCode)}
                                className="h-3.5 w-3.5 rounded text-[#2855C5] focus:ring-[#2855C5]"
                              />
                              <span className="text-xs">{m.flag}</span>
                              <span className="text-[11px] font-bold text-[#101F49]">
                                {isAr ? m.name.ar : m.name.en}
                              </span>
                            </label>
                            <span className="text-[10px] font-bold text-[#637084]">
                              {m.currency} ({isAr ? m.symbol.ar : m.symbol.en})
                            </span>
                          </div>
                          {isSelected && (
                            <div className="mt-2 flex items-center justify-end gap-1.5">
                              <span className="text-[10px] text-[#637084]">
                                {isAr ? 'السعر:' : 'Price:'}
                              </span>
                              <input
                                type="number"
                                min={0}
                                step="any"
                                value={marketPrices[mCode]}
                                onChange={(e) => handlePriceChange(mCode, Number(e.target.value))}
                                className="w-24 rounded border border-[#E2E8F0] px-2 py-1 text-xs font-semibold text-[#101F49] outline-none focus:border-[#2855C5]"
                              />
                              <span className="text-[11px] font-bold text-[#101F49]">
                                {isAr ? m.symbol.ar : m.symbol.en}
                              </span>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* 3. Global Option */}
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 shadow-2xs">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={selectedMarkets.includes('GLOBAL')}
                        onChange={() => toggleMarket('GLOBAL')}
                        className="h-4 w-4 rounded text-[#2855C5] focus:ring-[#2855C5]"
                      />
                      <span className="text-sm">🌍</span>
                      <div>
                        <span className="text-xs font-bold text-[#101F49]">
                          {isAr ? 'الخيار العالمي (بالدولار الأمريكي USD)' : 'Global Option (USD)'}
                        </span>
                        <p className="text-[10px] text-[#637084]">
                          {isAr
                            ? 'يظهر لكافة الزوار من جميع دول العالم (باستثناء مصر والدول الست للخليج)'
                            : 'Displays to visitors from all countries worldwide (outside Egypt & the 6 GCC countries)'}
                        </p>
                      </div>
                    </label>

                    {selectedMarkets.includes('GLOBAL') && (
                      <div className="flex items-center gap-2 self-end sm:self-auto">
                        <span className="text-xs font-semibold text-[#637084]">
                          {isAr ? 'السعر ($):' : 'Price ($):'}
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={marketPrices.GLOBAL}
                          onChange={(e) => handlePriceChange('GLOBAL', Number(e.target.value))}
                          className="w-24 rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs font-semibold text-[#101F49] outline-none focus:border-[#2855C5]"
                        />
                        <span className="text-xs font-bold text-[#101F49]">$ USD</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Tags */}
              <label className="block text-xs font-bold text-[#101F49]">
                {isAr ? 'الوسوم (مفصولة بفاصلة)' : 'Tags (Comma separated)'}
                <input
                  value={tagsStr}
                  onChange={(e) => setTagsStr(e.target.value)}
                  placeholder={isAr ? 'مثال: تسويق، استراتيجية، ريادة أعمال' : 'e.g. strategy, seo, branding, portfolio'}
                  className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 text-xs outline-none focus:border-[#2855C5]"
                />
              </label>

              {/* Additional Client Questions / Intake Form */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <label className="block text-xs font-bold text-[#101F49]">
                      {isAr ? 'أسئلة ونماذج إضافية من الخبير للعميل' : 'Client Intake Form & Questions'}
                    </label>
                    <p className="text-[11px] text-[#637084] mt-0.5">
                      {isAr
                        ? 'اطلب من العملاء تفاصيل أو ملفات محددة عند الحجز (إجابة نصية، مستند PDF، أو صورة).'
                        : 'Ask clients for specific details or files upon booking. Answers can be text (string), PDF document, or image.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIntakeQuestions([
                        ...intakeQuestions,
                        {
                          id: `q_${Date.now()}_${intakeQuestions.length}`,
                          question: '',
                          type: 'string',
                          required: false,
                        },
                      ])
                    }}
                    className="self-start sm:self-auto rounded-xl border border-[#2855C5] bg-[#E8EFFF] px-3 py-1.5 text-xs font-bold text-[#2855C5] hover:bg-[#2855C5] hover:text-white transition shrink-0"
                  >
                    {isAr ? '+ إضافة سؤال' : '+ Add Question'}
                  </button>
                </div>

                {intakeQuestions.length === 0 ? (
                  <p className="text-[11px] text-[#8b94a1] italic">
                    {isAr
                      ? 'لم تتم إضافة أسئلة بعد. اضغط «+ إضافة سؤال» إذا كنت تحتاج معلومات أو ملف PDF أو صورة من العميل قبل الجلسة.'
                      : 'No intake questions added yet. Click "+ Add Question" if you need information, a PDF, or an image from the client before the session.'}
                  </p>
                ) : (
                  <div className="space-y-3 pt-1">
                    {intakeQuestions.map((q, idx) => (
                      <div
                        key={q.id || idx}
                        className="rounded-xl border border-[#E2E8F0] bg-white p-3 space-y-2 shadow-2xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-[#101F49]">
                              {isAr ? `السؤال رقم ${idx + 1}` : `Question #${idx + 1}`}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveIntakeQuestion(idx, 'up')}
                                className="size-5 rounded border border-[#E2E8F0] bg-[#F1F5F9] flex items-center justify-center text-[#101F49] hover:bg-[#E2E8F0] disabled:opacity-30 disabled:cursor-not-allowed transition"
                                title={isAr ? 'تحريك للأعلى' : 'Move up'}
                              >
                                <ChevronUp size={11} />
                              </button>
                              <button
                                type="button"
                                disabled={idx === intakeQuestions.length - 1}
                                onClick={() => moveIntakeQuestion(idx, 'down')}
                                className="size-5 rounded border border-[#E2E8F0] bg-[#F1F5F9] flex items-center justify-center text-[#101F49] hover:bg-[#E2E8F0] disabled:opacity-30 disabled:cursor-not-allowed transition"
                                title={isAr ? 'تحريك للأسفل' : 'Move down'}
                              >
                                <ChevronDown size={11} />
                              </button>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setIntakeQuestions(intakeQuestions.filter((_, i) => i !== idx))
                            }
                            className="text-rose-600 hover:text-rose-800 text-xs font-bold"
                          >
                            {isAr ? 'حذف ✕' : 'Remove ✕'}
                          </button>
                        </div>
                        <input
                          type="text"
                          value={q.question}
                          onChange={(e) => {
                            const updated = [...intakeQuestions]
                            updated[idx].question = e.target.value
                            setIntakeQuestions(updated)
                          }}
                          placeholder={
                            isAr
                              ? 'مثال: صف التحدي الحالي لديك، أو ارفع ملف العرض التقديمي (PDF) / التصميمات'
                              : 'e.g. Describe your current challenge, or upload your pitch deck (PDF) / design files (Image)'
                          }
                          className="w-full rounded-xl border border-[#E2E8F0] px-3 py-1.5 text-xs outline-none focus:border-[#2855C5]"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-medium text-[#637084]">
                              {isAr ? 'نوع الإجابة:' : 'Answer Format:'}
                            </span>
                            <select
                              value={q.type}
                              onChange={(e) => {
                                const updated = [...intakeQuestions]
                                updated[idx].type = e.target.value as 'string' | 'pdf' | 'image'
                                setIntakeQuestions(updated)
                              }}
                              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-semibold text-[#101F49] outline-none"
                            >
                              <option value="string">{isAr ? 'إجابة نصية' : 'Text Answer (String)'}</option>
                              <option value="pdf">{isAr ? 'رفع مستند PDF' : 'PDF Document Upload'}</option>
                              <option value="image">{isAr ? 'رفع ملف صورة' : 'Image File Upload'}</option>
                            </select>
                          </div>
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-[#101F49] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(q.required)}
                              onChange={(e) => {
                                const updated = [...intakeQuestions]
                                updated[idx].required = e.target.checked
                                setIntakeQuestions(updated)
                              }}
                              className="size-3.5 rounded accent-[#2855C5]"
                            />
                            {isAr ? 'إلزامي' : 'Required'}
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Compliance Controls & Toggles */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                <label className="flex items-start gap-2.5 text-xs font-bold text-[#101F49] cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={adultsOnly}
                    onChange={(e) => setAdultsOnly(e.target.checked)}
                    className="mt-0.5 size-4 rounded accent-[#2855C5]"
                  />
                  <span>
                    {isAr
                      ? 'أقر بأن هذا العرض لا يتضمن أي خدمات مستبعدة ولا يقدم أي ادعاءات غير موثقة بالاعتماد أو الاعتراف الرسمي. *'
                      : 'I confirm this offer does not include any excluded services and does not make unverified "accredited" or "officially recognized" claims. *'}
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-6 pt-1 border-t border-[#E2E8F0]">
                  <label className="flex items-center gap-2 text-xs font-bold text-[#101F49] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="size-4 rounded accent-[#2855C5]"
                    />
                    {isAr ? 'نشط (يُنشر فور موافقة الإدارة)' : 'Active (Publish once approved by Admin)'}
                  </label>
                  <label className="flex items-center gap-2 text-xs font-bold text-[#101F49] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isMostBooked}
                      onChange={(e) => setIsMostBooked(e.target.checked)}
                      className="size-4 rounded accent-[#2855C5]"
                    />
                    {isAr ? 'تمييز بشارة «الأكثر حجزاً»' : 'Mark as "Most Booked" badge'}
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[#E2E8F0] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-full border border-[#E2E8F0] px-5 py-2 text-xs font-bold text-[#637084] hover:border-[#101F49]"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-full bg-[#2855C5] px-6 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#101F49] disabled:opacity-50"
                >
                  {saving
                    ? isAr ? 'جاري الحفظ...' : 'Saving...'
                    : editingService
                      ? isAr ? 'حفظ التغييرات' : 'Save Changes'
                      : isAr ? 'إرسال العرض للمراجعة' : 'Submit Offer for Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pending Edit Request Announcement Modal (with Quick Pause option) */}
      {pendingEditNotice && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setPendingEditNotice(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-[#E2E8F0] bg-white p-6 sm:p-7 shadow-2xl space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto grid size-12 place-items-center rounded-full bg-amber-100 text-amber-800">
              <ShieldAlert size={22} />
            </div>
            <h3 className="text-base font-bold text-[#101F49]">
              {isAr ? 'تم إرسال طلب التعديل لمراجعة الإدارة' : 'Edit Request Submitted for Review'}
            </h3>
            <p className="text-xs text-[#637084] leading-relaxed">
              {isAr
                ? 'ستبقى خدمتك ظاهرة كما هي بالبيانات المعتمدة السابقة حتى تتم الموافقة على التعديلات من الإدارة. إذا كنت لا ترغب في أن يرى العملاء البيانات القديمة خلال فترة المراجعة، يمكنك إيقاف الخدمة مؤقتاً (سيؤدي ذلك إلى إخفائها من السوق).'
                : 'Your service will stay live as-is with the previous approved info until your edit request is approved by admin. If you don’t want anyone to see the old data in the meantime, you can pause the service (this will hide it from the market).'}
            </p>
            {!pendingEditNotice.isActive && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-900">
                {isAr
                  ? 'تم إيقاف الخدمة مؤقتاً وإخفاؤها من السوق. يمكنك إعادة نشرها في أي وقت.'
                  : 'This service is now paused and hidden from the market. You can resume it anytime.'}
              </div>
            )}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
              {pendingEditNotice.isActive && (
                <button
                  type="button"
                  disabled={togglingPauseId === pendingEditNotice.serviceId}
                  onClick={() => handleTogglePause(pendingEditNotice.serviceId, false)}
                  className="w-full sm:w-auto rounded-full border border-amber-300 bg-amber-50 px-5 py-2.5 text-xs font-bold text-amber-900 hover:bg-amber-100 transition disabled:opacity-50"
                >
                  {togglingPauseId === pendingEditNotice.serviceId
                    ? isAr ? 'جاري الإيقاف...' : 'Pausing...'
                    : isAr ? 'إيقاف الخدمة مؤقتاً (إخفاء من السوق)' : 'Pause Service (Hide from Market)'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPendingEditNotice(null)}
                className="w-full sm:w-auto rounded-full bg-[#101F49] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#2855C5] transition"
              >
                {pendingEditNotice.isActive
                  ? isAr ? 'إبقاء الخدمة نشطة وإغلاق' : 'Keep Live & Done'
                  : isAr ? 'تم' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
