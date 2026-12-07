'use client'

import React, { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BokBok } from '@/components/brand/bok-bok'
import {
  CATEGORIES,
  isAllowedMvpCategory,
  isAllowedMvpSubcategory,
} from '@/lib/data/categories'
import { CloudinaryUploadWidget } from '@/components/ui/cloudinary-upload-widget'
import { NotificationSettingsCard } from '@/components/notifications/notification-settings-card'
import { useLanguage } from '@/lib/i18n/language-context'
import { Lock, Plus, Trash2, FileText, Building2, UserCheck, CreditCard, CheckCircle2, Clock } from 'lucide-react'

interface CertificateItem {
  title: string
  fileUrl: string
  fileType: 'pdf' | 'image'
}

export default function ExpertProfilePage() {
  const router = useRouter()
  const { isAr, locale, localeHref } = useLanguage()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [saveModalOpen, setSaveModalOpen] = useState(false)
  const [savedPendingReview, setSavedPendingReview] = useState(false)

  const [profile, setProfile] = useState<any>(null)
  const [accountType, setAccountType] = useState<'expert' | 'organization'>('expert')
  const [fName, setFName] = useState('')
  const [lName, setLName] = useState('')
  const [role, setRole] = useState('')
  const [location, setLocation] = useState('')
  const [phone, setPhone] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [categorySlug, setCategorySlug] = useState('marketing')
  const [subcategorySlug, setSubcategorySlug] = useState('marketing-strategy')
  const [bio, setBio] = useState('')
  const [about, setAbout] = useState('')
  const [tagsStr, setTagsStr] = useState('')
  const [image, setImage] = useState('')

  // Payout Preferences
  const [preferredPayoutMethod, setPreferredPayoutMethod] = useState<'instapay' | 'bank_account'>('instapay')
  const [instapayUsername, setInstapayUsername] = useState('')
  const [bankName, setBankName] = useState('')
  const [accountHolderName, setAccountHolderName] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [iban, setIban] = useState('')

  // Verification Documents
  const [nationalIdFrontUrl, setNationalIdFrontUrl] = useState('')
  const [nationalIdBackUrl, setNationalIdBackUrl] = useState('')
  const [commercialRegisterNumber, setCommercialRegisterNumber] = useState('')
  const [taxNumber, setTaxNumber] = useState('')
  const [commercialRegisterUrl, setCommercialRegisterUrl] = useState('')
  const [taxIdDocumentUrl, setTaxIdDocumentUrl] = useState('')

  // Optional Certificates
  const [certificates, setCertificates] = useState<CertificateItem[]>([])
  const [newCertTitle, setNewCertTitle] = useState('')
  const [newCertUrl, setNewCertUrl] = useState('')
  const [newCertType, setNewCertType] = useState<'pdf' | 'image'>('image')

  // Admin-Only Social Media Links
  const [linkedin, setLinkedin] = useState('')
  const [instagram, setInstagram] = useState('')
  const [facebook, setFacebook] = useState('')
  const [website, setWebsite] = useState('')

  // Suggested Category
  const [showSuggestCategory, setShowSuggestCategory] = useState(false)
  const [suggestedCategoryName, setSuggestedCategoryName] = useState('')
  const [suggestedSubcategoryName, setSuggestedSubcategoryName] = useState('')
  const [suggestedCategoryNotes, setSuggestedCategoryNotes] = useState('')

  const [categoriesList, setCategoriesList] = useState<any[]>(CATEGORIES)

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
      .catch((err) => console.error('Failed to load categories:', err))

    fetch('/api/dashboard/profile')
      .then((res) => res.json())
      .then((json) => {
        if (json.success && json.data) {
          const raw = json.data
          const d = raw.hasPendingInfoUpdate && raw.pendingInfoUpdate
            ? { ...raw, ...raw.pendingInfoUpdate }
            : raw
          setProfile(raw)
          if (d.accountType === 'organization' || d.accountType === 'expert') {
            setAccountType(d.accountType)
          }
          if (d.fName || d.lName) {
            setFName(d.fName || '')
            setLName(d.lName || '')
          } else if (d.name) {
            const parts = String(d.name).trim().split(/\s+/)
            setFName(parts[0] || '')
            setLName(parts.slice(1).join(' ') || '')
          }
          setRole(d.role || '')
          setLocation(d.location || '')
          setPhone(d.phone || '')
          setWhatsapp(d.whatsapp || '')
          const validCat = isAllowedMvpCategory(d.categorySlug) ? d.categorySlug : 'marketing'
          const fallbackCatObj = CATEGORIES.find((c) => c.slug === validCat) || CATEGORIES[0]
          const validSub = isAllowedMvpSubcategory(validCat, d.subcategorySlug)
            ? d.subcategorySlug
            : fallbackCatObj.subcategories[0]?.slug || ''
          setCategorySlug(validCat)
          setSubcategorySlug(validSub)
          setBio(d.bio || '')
          setAbout(d.about || '')
          setTagsStr(d.tags?.join(', ') || '')
          setImage(d.avatarUrl || d.image || '')
          if (d.preferredPayoutMethod === 'bank_account' || d.preferredPayoutMethod === 'instapay') {
            setPreferredPayoutMethod(d.preferredPayoutMethod)
          }
          setInstapayUsername(d.instapayUsername || '')
          if (d.bankAccount) {
            setBankName(d.bankAccount.bankName || '')
            setAccountHolderName(d.bankAccount.accountHolderName || '')
            setAccountNumber(d.bankAccount.accountNumber || '')
            setIban(d.bankAccount.iban || '')
          }
          if (d.nationalIdFrontUrl) setNationalIdFrontUrl(d.nationalIdFrontUrl)
          if (d.nationalIdBackUrl) setNationalIdBackUrl(d.nationalIdBackUrl)
          if (d.commercialRegisterNumber) setCommercialRegisterNumber(d.commercialRegisterNumber)
          if (d.taxNumber) setTaxNumber(d.taxNumber)
          if (d.commercialRegisterUrl) setCommercialRegisterUrl(d.commercialRegisterUrl)
          if (d.taxIdDocumentUrl) setTaxIdDocumentUrl(d.taxIdDocumentUrl)
          if (Array.isArray(d.certificates)) setCertificates(d.certificates)
          if (d.socialLinks) {
            setLinkedin(d.socialLinks.linkedin || '')
            setInstagram(d.socialLinks.instagram || '')
            setFacebook(d.socialLinks.facebook || '')
            setWebsite(d.socialLinks.website || '')
          }
          if (d.suggestedCategory) {
            setShowSuggestCategory(true)
            setSuggestedCategoryName(d.suggestedCategory.categoryName || '')
            setSuggestedSubcategoryName(d.suggestedCategory.subcategoryName || '')
            setSuggestedCategoryNotes(d.suggestedCategory.notes || '')
          }
        }
      })
      .finally(() => setLoading(false))
  }, [])

  const handleAddCertificate = () => {
    if (!newCertTitle.trim() || !newCertUrl) {
      alert(locale('Please enter a certificate title and upload the file (PDF or image).', 'يرجى إدخال عنوان الشهادة ورفع الملف (PDF أو صورة).'))
      return
    }
    setCertificates((prev) => [
      ...prev,
      {
        title: newCertTitle.trim(),
        fileUrl: newCertUrl,
        fileType: newCertType,
      },
    ])
    setNewCertTitle('')
    setNewCertUrl('')
    setNewCertType('image')
  }

  const handleRemoveCertificate = (index: number) => {
    setCertificates((prev) => prev.filter((_, i) => i !== index))
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setMessage('')
    setErrorMessage('')

    const hasInstapay = Boolean(instapayUsername.trim())
    const hasBank = Boolean(accountNumber.trim() || iban.trim())

    if (!hasInstapay && !hasBank) {
      setErrorMessage(locale('Please provide at least one payout method (InstaPay or Bank Account).', 'يرجى إضافة وسيلة استلام أرباح واحدة على الأقل (إنستاباي أو حساب بنكي).'))
      setSaving(false)
      return
    }
    if (preferredPayoutMethod === 'instapay' && !hasInstapay) {
      setErrorMessage(locale('Please enter your InstaPay handle or phone number since InstaPay is selected as preferred.', 'يرجى إدخال عنوان إنستاباي أو رقم الهاتف لأن إنستاباي هو الوسيلة المفضلة.'))
      setSaving(false)
      return
    }
    if (preferredPayoutMethod === 'bank_account' && !hasBank) {
      setErrorMessage(locale('Please enter your Bank Account Number or IBAN since Bank Account is selected as preferred.', 'يرجى إدخال رقم الحساب البنكي أو الآيبان لأن الحساب البنكي هو الوسيلة المفضلة.'))
      setSaving(false)
      return
    }

    const finalCertificates = [...certificates]
    if (newCertTitle.trim() && newCertUrl) {
      finalCertificates.push({
        title: newCertTitle.trim(),
        fileUrl: newCertUrl,
        fileType: newCertType,
      })
      setCertificates(finalCertificates)
      setNewCertTitle('')
      setNewCertUrl('')
    }

    try {
      const fullName = `${fName.trim()} ${lName.trim()}`.trim()
      const res = await fetch('/api/dashboard/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountType,
          fName: fName.trim(),
          lName: lName.trim(),
          name: fullName,
          role: role.trim(),
          location: location.trim(),
          phone: phone.trim(),
          whatsapp: whatsapp.trim(),
          categorySlug,
          subcategorySlug,
          suggestedCategory:
            showSuggestCategory && (suggestedCategoryName.trim() || suggestedSubcategoryName.trim())
              ? {
                categoryName: suggestedCategoryName.trim(),
                subcategoryName: suggestedSubcategoryName.trim(),
                notes: suggestedCategoryNotes.trim(),
              }
              : null,
          bio,
          about,
          tags: tagsStr
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          image,
          avatarUrl: image,
          nationalIdFrontUrl,
          nationalIdBackUrl,
          commercialRegisterNumber: commercialRegisterNumber.trim(),
          taxNumber: taxNumber.trim(),
          commercialRegisterUrl,
          taxIdDocumentUrl,
          certificates: finalCertificates,
          socialLinks: {
            linkedin: linkedin.trim(),
            instagram: instagram.trim(),
            facebook: facebook.trim(),
            website: website.trim(),
          },
          preferredPayoutMethod,
          instapayUsername: instapayUsername.trim(),
          bankAccount: {
            bankName: bankName.trim(),
            accountHolderName: accountHolderName.trim(),
            accountNumber: accountNumber.trim(),
            iban: iban.trim(),
          },
        }),
      })
      const json = await res.json()
      if (json.success) {
        const isPending = Boolean(json.pendingReview)
        setSavedPendingReview(isPending)
        setMessage(
          isPending
            ? locale(
                'Info saved! Critical changes (name, description, certificates, etc.) have been submitted for admin review.',
                'تم الحفظ! تم إرسال التعديلات الأساسية (الاسم، الوصف، الشهادات، إلخ) لمراجعة الإدارة.'
              )
            : locale('Info saved successfully!', 'تم حفظ البيانات بنجاح!')
        )
        setSaveModalOpen(true)
        setProfile((prev: any) =>
          prev
            ? {
              ...prev,
              slug: json.slug || prev.slug,
              hasPendingInfoUpdate: isPending ? true : prev.hasPendingInfoUpdate,
              pendingInfoRejectionReason: isPending ? null : prev.pendingInfoRejectionReason,
            }
            : prev
        )
        router.refresh()
      } else {
        setErrorMessage(json.error || locale('Failed to update info', 'فشل تحديث البيانات'))
      }
    } catch (err: any) {
      setErrorMessage(err?.message || locale('Error updating info', 'حدث خطأ أثناء تحديث البيانات'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="p-12 text-center text-xs text-muted-foreground">
        {locale('Loading info...', 'جاري تحميل البيانات...')}
      </div>
    )
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">
            {locale('Info', 'المعلومات والإعدادات')}
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isAr ? (
              <>إدارة بيانات حسابك على <BokBok />، مستندات التوثيق، طرق استلام الأرباح، ومعلومات ملفك العام.</>
            ) : (
              <>Manage your <BokBok /> account details, verification documents, payout preferences, and directory info.</>
            )}
          </p>
        </div>
        {profile?.slug && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (typeof window === 'undefined') return
                const url = `${window.location.origin}${isAr ? '/ar' : ''}/experts/${profile.slug}?ref=${encodeURIComponent(profile.slug)}`
                navigator.clipboard.writeText(url)
                setMessage(
                  locale(
                    'Personal referral link copied! Clients booking within 30 days count as your direct referrals.',
                    'تم نسخ رابط الإحالة الشخصي! العملاء الذين يحجزون خلال 30 يوماً يُحتسبون كإحالة مباشرة لك.'
                  )
                )
              }}
              className="rounded-full bg-[#14243b] px-4 py-2 text-xs font-bold text-white hover:bg-[#2855C5] transition"
            >
              {locale('Copy Referral Link', 'نسخ رابط الإحالة')}
            </button>
            <Link
              href={localeHref(`/experts/${profile.slug}`)}
              target="_blank"
              className="rounded-full border border-border bg-surface px-4 py-2 text-xs font-bold text-primary hover:border-primary"
            >
              {locale('Preview Profile ↗', 'معاينة الملف العام ↗')}
            </Link>
          </div>
        )}
      </div>

      {profile?.hasPendingInfoUpdate && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-900">
          <Clock size={16} className="shrink-0 text-amber-600 mt-0.5" />
          <div>
            <p className="font-bold">
              {locale('Info Update Under Admin Review', 'تحديث البيانات قيد مراجعة الإدارة')}
            </p>
            <p className="mt-0.5 text-amber-800/90">
              {locale(
                'Your recent edits to critical profile fields (name, description, certificates, or verification documents) are awaiting admin approval before appearing on your public profile.',
                'تعديلاتك الأخيرة على الحقول الأساسية (الاسم، الوصف، الشهادات، أو مستندات التوثيق) بانتظار موافقة الإدارة قبل ظهورها في صفحتك العامة.'
              )}
            </p>
          </div>
        </div>
      )}

      {profile?.pendingInfoRejectionReason && !profile?.hasPendingInfoUpdate && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
          <p className="font-bold">
            {locale('Previous Info Update Feedback:', 'ملاحظات الإدارة على التحديث السابق:')}
          </p>
          <p className="mt-0.5">{profile.pendingInfoRejectionReason}</p>
        </div>
      )}

      {message && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
          {message}
        </div>
      )}

      {errorMessage && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
          {errorMessage}
        </div>
      )}

      {/* Homepage Spotlight Status */}
      <div
        className={`rounded-3xl border p-5 sm:p-6 transition-all ${profile?.featuredHome
            ? 'border-amber-300 bg-gradient-to-r from-amber-50/90 via-amber-50/60 to-surface text-amber-950 shadow-xs'
            : 'border-border bg-surface text-foreground'
          }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div
              className={`size-11 shrink-0 rounded-2xl grid place-items-center text-xl shadow-xs ${profile?.featuredHome
                  ? 'bg-amber-400/30 border border-amber-400/50 text-amber-900'
                  : 'bg-muted border border-border text-muted-foreground'
                }`}
            >
              ★
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-primary">
                  {locale('Homepage Spotlight Status', 'حالة الظهور في الصفحة الرئيسية')}
                </h3>
                {profile?.featuredHome ? (
                  <span className="rounded-full bg-amber-400/30 border border-amber-500/40 px-2.5 py-0.5 text-[10px] font-black text-amber-950 uppercase tracking-wider">
                    {locale('Featured on Home', 'مميز في الرئيسية')}
                  </span>
                ) : (
                  <span className="rounded-full bg-muted border border-border px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                    {locale('Standard Directory', 'الدليل العام')}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground leading-relaxed max-w-xl">
                {profile?.featuredHome
                  ? locale(
                      'Congratulations! Your profile is actively featured in the "Meet vetted specialists" showcase on the BokBok homepage, giving you maximum client visibility.',
                      'تهانينا! ملفك الشخصي معروض حالياً ضمن الخبراء المميزين في الصفحة الرئيسية لبوك بوك مما يمنحك أعلى ظهور للعملاء.'
                    )
                  : locale(
                      'Platform administrators curate standout and verified specialists to be spotlighted directly on the BokBok homepage.',
                      'تختار إدارة المنصة الخبراء المتميزين والموثقين للظهور مباشرة في الصفحة الرئيسية لبوك بوك.'
                    )}
              </p>
            </div>
          </div>

          <div className="shrink-0 flex items-center">
            {profile?.featuredHome ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-1.5 text-xs font-bold text-emerald-800">
                <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                {locale('Live on Homepage', 'نشط في الرئيسية')}
              </span>
            ) : (
              <span className="text-[11px] font-semibold text-muted-foreground italic">
                {locale('Curated by Admin', 'تُدار بواسطة الإدارة')}
              </span>
            )}
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-3xl border border-border bg-surface p-6 sm:p-8 shadow-sm space-y-6"
      >
        {/* Photo Upload */}
        <div className="flex items-center gap-5 border-b border-border pb-6">
          <div className="relative size-20 overflow-hidden rounded-full border border-border bg-muted">
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image} alt="Profile" className="size-full object-cover" />
            ) : (
              <div className="grid size-full place-items-center text-xs font-black text-muted-foreground">
                {locale('PHOTO', 'صورة')}
              </div>
            )}
          </div>
          <div>
            <CloudinaryUploadWidget
              folder="bokbok/avatars"
              cropping={true}
              croppingAspectRatio={1}
              fallbackType="avatar"
              onSuccess={(result) => {
                setImage(result.url)
                setErrorMessage('')
                setMessage(
                  locale(
                    'Photo uploaded. Click "Save Info Changes" below to apply.',
                    'تم رفع الصورة. اضغط على «حفظ التغييرات» بالأسفل لتطبيقها.'
                  )
                )
              }}
            >
              <button
                type="button"
                className="inline-block cursor-pointer rounded-full border border-border bg-surface px-4 py-2 text-xs font-bold text-primary hover:border-primary hover:shadow-sm transition"
              >
                {locale('Change Profile Photo', 'تغيير الصورة الشخصية')}
              </button>
            </CloudinaryUploadWidget>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {locale(
                'Displayed in your dashboard avatar circle and public directory card.',
                'تظهر في لوحة التحكم وفي بطاقتك في الدليل العام.'
              )}
            </p>
          </div>
        </div>

        {/* Account Type */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setAccountType('expert')}
            className={`flex items-center gap-3 rounded-2xl border p-3.5 text-start transition ${accountType === 'expert'
              ? 'border-primary bg-primary text-white'
              : 'border-border bg-background text-foreground hover:border-primary'
              }`}
          >
            <UserCheck size={16} className={accountType === 'expert' ? 'text-accent' : 'text-primary'} />
            <div>
              <p className="text-xs font-bold">{locale('Individual Expert', 'خبير فردي')}</p>
              <p className={`text-[10px] ${accountType === 'expert' ? 'text-white/75' : 'text-muted-foreground'}`}>
                {locale('National ID / Passport', 'بطاقة الرقم القومي / جواز السفر')}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setAccountType('organization')}
            className={`flex items-center gap-3 rounded-2xl border p-3.5 text-start transition ${accountType === 'organization'
              ? 'border-primary bg-primary text-white'
              : 'border-border bg-background text-foreground hover:border-primary'
              }`}
          >
            <Building2 size={16} className={accountType === 'organization' ? 'text-accent' : 'text-primary'} />
            <div>
              <p className="text-xs font-bold">{locale('Organization', 'مؤسسة / شركة')}</p>
              <p className={`text-[10px] ${accountType === 'organization' ? 'text-white/75' : 'text-muted-foreground'}`}>
                {locale('Commercial Register & Tax ID', 'سجل تجاري ورقم ضريبي')}
              </p>
            </div>
          </button>
        </div>

        {/* First Name (fName) & Last Name (lName) */}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-bold text-primary">
            {locale('First Name *', 'الاسم الأول *')}
            <input
              required
              value={fName}
              onChange={(e) => setFName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border px-3.5 py-2.5 text-xs outline-none focus:border-accent"
            />
          </label>
          <label className="text-xs font-bold text-primary">
            {locale('Last Name *', 'اسم العائلة *')}
            <input
              required
              value={lName}
              onChange={(e) => setLName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border px-3.5 py-2.5 text-xs outline-none focus:border-accent"
            />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-bold text-primary">
            {locale('Professional Headline *', 'المسمى المهني *')}
            <input
              required
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder={locale('e.g. Marketing Strategy Consultant', 'مثال: مستشار استراتيجيات التسويق')}
              className="mt-1.5 w-full rounded-xl border border-border px-3.5 py-2.5 text-xs outline-none focus:border-accent"
            />
          </label>
          <label className="text-xs font-bold text-primary">
            {locale('Location', 'الموقع')}
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={locale('e.g. Cairo, Egypt or Remote', 'مثال: القاهرة، مصر أو عن بُعد')}
              className="mt-1.5 w-full rounded-xl border border-border px-3.5 py-2.5 text-xs outline-none focus:border-accent"
            />
          </label>
        </div>

        {/* Admin-Only Phone & WhatsApp */}
        <div className="rounded-2xl border border-border bg-muted/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
              <Lock size={13} className="text-accent" />
              {locale('Admin Contact (Phone & WhatsApp)', 'بيانات التواصل للإدارة (الهاتف وواتساب)')}
            </span>
            <span className="rounded-full bg-secondary border border-accent/40 px-2.5 py-0.5 text-[10px] font-bold text-primary">
              {locale('Admin Only • Hidden from Clients', 'للإدارة فقط • مخفي عن العملاء')}
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-bold text-primary">
              {locale('Phone Number', 'رقم الهاتف')}
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+20 100 000 0000"
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs outline-none focus:border-accent"
              />
            </label>
            <label className="text-xs font-bold text-primary">
              {locale('WhatsApp Number', 'رقم الواتساب')}
              <input
                type="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="+20 100 000 0000"
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs outline-none focus:border-accent"
              />
            </label>
          </div>
        </div>

        {/* Payout Preferences */}
        <div className="rounded-2xl border border-border bg-muted/30 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
              <CreditCard size={14} className="text-accent" />
              {locale('Payout Preferences (InstaPay or Bank Account)', 'تفضيلات استلام الأرباح (إنستاباي أو حساب بنكي)')}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setPreferredPayoutMethod('instapay')}
              className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition text-start ${preferredPayoutMethod === 'instapay'
                ? 'border-primary bg-primary text-white'
                : 'border-border bg-surface text-foreground hover:border-primary'
                }`}
            >
              {locale('Prefer InstaPay', 'أفضّل إنستاباي')}
            </button>
            <button
              type="button"
              onClick={() => setPreferredPayoutMethod('bank_account')}
              className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition text-start ${preferredPayoutMethod === 'bank_account'
                ? 'border-primary bg-primary text-white'
                : 'border-border bg-surface text-foreground hover:border-primary'
                }`}
            >
              {locale('Prefer Bank Account', 'أفضّل التحويل البنكي')}
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-bold text-primary sm:col-span-2">
              {locale('InstaPay Address / Phone', 'عنوان إنستاباي / رقم الهاتف')} {preferredPayoutMethod === 'instapay' ? '*' : locale('(Optional)', '(اختياري)')}
              <input
                required={preferredPayoutMethod === 'instapay'}
                value={instapayUsername}
                onChange={(e) => setInstapayUsername(e.target.value)}
                placeholder="e.g. yourname@instapay or 010xxxxxxxx"
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs outline-none focus:border-accent"
              />
            </label>
            <label className="text-xs font-bold text-primary">
              {locale('Bank Name (Optional)', 'اسم البنك (اختياري)')}
              <input
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder={locale('e.g. CIB, QNB', 'مثال: CIB، QNB، البنك الأهلي')}
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs outline-none focus:border-accent"
              />
            </label>
            <label className="text-xs font-bold text-primary">
              {locale('Account Holder Name (Optional)', 'اسم صاحب الحساب (اختياري)')}
              <input
                value={accountHolderName}
                onChange={(e) => setAccountHolderName(e.target.value)}
                placeholder={locale('Account holder name', 'الاسم كما هو مسجل في البنك')}
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs outline-none focus:border-accent"
              />
            </label>
            <label className="text-xs font-bold text-primary">
              {locale('Account Number (Optional)', 'رقم الحساب (اختياري)')}
              <input
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder={locale('Account number', 'رقم الحساب البنكي')}
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs outline-none focus:border-accent"
              />
            </label>
            <label className="text-xs font-bold text-primary">
              {locale('IBAN (Optional)', 'رقم الآيبان IBAN (اختياري)')}
              <input
                value={iban}
                onChange={(e) => setIban(e.target.value)}
                placeholder="EG00..."
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs outline-none focus:border-accent"
              />
            </label>
          </div>
        </div>

        {/* Category & Subcategory + Suggest New */}
        <div className="rounded-2xl border border-border p-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-bold text-primary">
              {locale('Primary Category', 'التصنيف الرئيسي')}
              <select
                value={categorySlug}
                onChange={(e) => {
                  setCategorySlug(e.target.value)
                  const cat = categoriesList.find((c) => c.slug === e.target.value)
                  setSubcategorySlug(cat?.subcategories?.[0]?.slug || '')
                }}
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs outline-none focus:border-accent"
              >
                {categoriesList.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {isAr ? (c.title?.ar || c.name?.ar || c.title?.en) : (c.title?.en || c.name?.en)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold text-primary">
              {locale('Primary Subcategory', 'التصنيف الفرعي')}
              <select
                value={subcategorySlug}
                onChange={(e) => setSubcategorySlug(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs outline-none focus:border-accent"
              >
                {(selectedCategory?.subcategories || []).map((sub: any) => (
                  <option key={sub.slug} value={sub.slug}>
                    {isAr ? (sub.title?.ar || sub.name?.ar || sub.title?.en) : (sub.title?.en || sub.name?.en)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="border-t border-border pt-3">
            <button
              type="button"
              onClick={() => setShowSuggestCategory(!showSuggestCategory)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
            >
              <Plus size={14} className="text-accent" />
              {showSuggestCategory
                ? locale('Hide category / subcategory suggestion', 'إخفاء اقتراح تصنيف جديد')
                : locale('Suggest adding a new category or subcategory', 'اقتراح إضافة تصنيف رئيسي أو فرعي جديد')}
            </button>
            {showSuggestCategory && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2 rounded-xl border border-border bg-muted/30 p-3.5">
                <label className="text-xs font-bold text-primary">
                  {locale('Suggested Category', 'التصنيف المقترح')}
                  <input
                    value={suggestedCategoryName}
                    onChange={(e) => setSuggestedCategoryName(e.target.value)}
                    placeholder={locale('e.g. Sustainability', 'مثال: الاستدامة')}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
                  />
                </label>
                <label className="text-xs font-bold text-primary">
                  {locale('Suggested Subcategory', 'التصنيف الفرعي المقترح')}
                  <input
                    value={suggestedSubcategoryName}
                    onChange={(e) => setSuggestedSubcategoryName(e.target.value)}
                    placeholder={locale('e.g. ESG Advisory', 'مثال: استشارات الحوكمة والبيئة')}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
                  />
                </label>
              </div>
            )}
          </div>
        </div>

        {/* Verification Documents (Individual vs Organization) */}
        <div className="rounded-2xl border border-border bg-muted/30 p-4 space-y-3">
          <h3 className="text-xs font-black uppercase tracking-wider text-primary">
            {accountType === 'organization'
              ? locale('Organization Legal Info (Commercial Register & Tax ID)', 'البيانات القانونية للمؤسسة (السجل التجاري والرقم الضريبي)')
              : locale('Verification Documents (National ID / Passport)', 'مستندات التحقق (البطاقة الشخصية / جواز السفر)')}
          </h3>
          {accountType === 'organization' ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="block text-xs font-bold text-primary">
                  {locale('Commercial Register No.', 'رقم السجل التجاري')}
                  <input
                    value={commercialRegisterNumber}
                    onChange={(e) => setCommercialRegisterNumber(e.target.value)}
                    placeholder={locale('Commercial register number', 'رقم السجل التجاري')}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
                  />
                </label>
                <CloudinaryUploadWidget
                  folder="bokbok/national_ids"
                  fallbackType="id_document"
                  allowPdf={true}
                  onSuccess={(result) => setCommercialRegisterUrl(result.url)}
                >
                  <button
                    type="button"
                    className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-bold text-primary hover:border-primary"
                  >
                    {commercialRegisterUrl
                      ? locale('✓ Commercial Register Uploaded (Replace)', '✓ تم رفع السجل التجاري (استبدال)')
                      : locale('Upload Commercial Register', 'رفع السجل التجاري')}
                  </button>
                </CloudinaryUploadWidget>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-primary">
                  {locale('Tax Number', 'الرقم الضريبي')}
                  <input
                    value={taxNumber}
                    onChange={(e) => setTaxNumber(e.target.value)}
                    placeholder={locale('Tax number', 'الرقم الضريبي')}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
                  />
                </label>
                <CloudinaryUploadWidget
                  folder="bokbok/national_ids"
                  fallbackType="id_document"
                  allowPdf={true}
                  onSuccess={(result) => setTaxIdDocumentUrl(result.url)}
                >
                  <button
                    type="button"
                    className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-bold text-primary hover:border-primary"
                  >
                    {taxIdDocumentUrl
                      ? locale('✓ Tax Card Uploaded (Replace)', '✓ تم رفع البطاقة الضريبية (استبدال)')
                      : locale('Upload Tax Card', 'رفع البطاقة الضريبية')}
                  </button>
                </CloudinaryUploadWidget>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-xl border border-border bg-surface p-3">
                <span className="text-xs font-bold text-primary">
                  {locale('National ID / Passport (Front)', 'البطاقة / جواز السفر (الوجه الأمامي)')}
                </span>
                <CloudinaryUploadWidget
                  folder="bokbok/national_ids"
                  fallbackType="id_document"
                  onSuccess={(result) => setNationalIdFrontUrl(result.url)}
                >
                  <button
                    type="button"
                    className="text-xs font-bold text-primary underline"
                  >
                    {nationalIdFrontUrl
                      ? locale('✓ Replace Front', '✓ استبدال الأمامي')
                      : locale('Upload Front', 'رفع الأمامي')}
                  </button>
                </CloudinaryUploadWidget>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-border bg-surface p-3">
                <span className="text-xs font-bold text-primary">
                  {locale('National ID (Back)', 'البطاقة الشخصية (الظهر)')}
                </span>
                <CloudinaryUploadWidget
                  folder="bokbok/national_ids"
                  fallbackType="id_document"
                  onSuccess={(result) => setNationalIdBackUrl(result.url)}
                >
                  <button
                    type="button"
                    className="text-xs font-bold text-primary underline"
                  >
                    {nationalIdBackUrl
                      ? locale('✓ Replace Back', '✓ استبدال الظهر')
                      : locale('Upload Back', 'رفع الظهر')}
                  </button>
                </CloudinaryUploadWidget>
              </div>
            </div>
          )}
        </div>

        {/* Optional Certificates */}
        <div className="rounded-2xl border border-border p-4 space-y-3">
          <h3 className="text-xs font-black uppercase tracking-wider text-primary">
            {locale('Certificates (Optional)', 'الشهادات والاعتمادات (اختياري)')}
          </h3>
          {certificates.length > 0 && (
            <div className="space-y-2">
              {certificates.map((cert, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <FileText size={14} className="text-primary" />
                    <span className="font-bold text-primary">{cert.title}</span>
                    <a
                      href={cert.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] text-muted-foreground underline"
                    >
                      ({cert.fileType.toUpperCase()}) ↗
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveCertificate(idx)}
                    className="text-destructive hover:opacity-80"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] items-end">
            <label className="text-xs font-bold text-primary">
              {locale('Certificate Title', 'اسم الشهادة')}
              <input
                value={newCertTitle}
                onChange={(e) => setNewCertTitle(e.target.value)}
                placeholder={locale('e.g. PMP Certified', 'مثال: شهادة PMP')}
                className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs outline-none focus:border-accent"
              />
            </label>
            <CloudinaryUploadWidget
              folder="bokbok/certificates"
              fallbackType="certificate"
              allowPdf={true}
              onSuccess={(result) => {
                setNewCertUrl(result.url)
                const isPdf = result.format === 'pdf' || result.url.toLowerCase().endsWith('.pdf')
                setNewCertType(isPdf ? 'pdf' : 'image')
              }}
            >
              <button
                type="button"
                className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-bold text-primary hover:border-primary"
              >
                {newCertUrl
                  ? locale('✓ File Selected', '✓ تم اختيار الملف')
                  : locale('Upload PDF/Image', 'رفع PDF / صورة')}
              </button>
            </CloudinaryUploadWidget>
            <button
              type="button"
              onClick={handleAddCertificate}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white"
            >
              {locale('+ Add', '+ إضافة')}
            </button>
          </div>
        </div>

        {/* Social Media Links (Admin Only & Optional) */}
        <div className="rounded-2xl border border-border bg-muted/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
              <Lock size={13} className="text-accent" />
              {locale('Social Media Links (Optional • Admin Verification Only)', 'روابط التواصل الاجتماعي (اختياري • للتحقق الإداري فقط)')}
            </span>
            <span className="rounded-full bg-secondary border border-accent/40 px-2.5 py-0.5 text-[10px] font-bold text-primary">
              {locale('Optional • Admin Only', 'اختياري • للإدارة فقط')}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {locale(
              'Adding your social media or portfolio links is optional and helps our admin team verify your profile faster. They are never shown publicly.',
              'إضافة روابط حساباتك أو معرض أعمالك أمر اختياري ويساعد فريقنا على توثيق ملفك بشكل أسرع، ولا تظهر هذه الروابط للجمهور أبداً.'
            )}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-bold text-primary">
              {locale('LinkedIn Profile URL', 'رابط لينكدإن')}{' '}
              <span className="font-normal text-muted-foreground">{locale('(Optional)', '(اختياري)')}</span>
              <input
                type="url"
                value={linkedin}
                onChange={(e) => setLinkedin(e.target.value)}
                placeholder="https://linkedin.com/in/yourprofile"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs font-normal outline-none focus:border-accent"
              />
            </label>
            <label className="block text-xs font-bold text-primary">
              {locale('Website / Portfolio URL', 'الموقع الإلكتروني / معرض الأعمال')}{' '}
              <span className="font-normal text-muted-foreground">{locale('(Optional)', '(اختياري)')}</span>
              <input
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://yourwebsite.com"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs font-normal outline-none focus:border-accent"
              />
            </label>
            <label className="block text-xs font-bold text-primary">
              {locale('Instagram URL', 'رابط إنستغرام')}{' '}
              <span className="font-normal text-muted-foreground">{locale('(Optional)', '(اختياري)')}</span>
              <input
                type="url"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="https://instagram.com/yourhandle"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs font-normal outline-none focus:border-accent"
              />
            </label>
            <label className="block text-xs font-bold text-primary">
              {locale('Facebook / Other URL', 'رابط فيسبوك / رابط آخر')}{' '}
              <span className="font-normal text-muted-foreground">{locale('(Optional)', '(اختياري)')}</span>
              <input
                type="url"
                value={facebook}
                onChange={(e) => setFacebook(e.target.value)}
                placeholder="https://facebook.com/yourpage"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs font-normal outline-none focus:border-accent"
              />
            </label>
          </div>
        </div>

        {/* Short Bio */}
        <label className="block text-xs font-bold text-primary">
          {locale('Short Bio (Card snippet)', 'نبذة مختصرة (تظهر في بطاقة الخبير)')}
          <input
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder={locale('1 sentence summary shown on directory cards', 'جملة مختصرة تلخص خبرتك وتظهر في البطاقات')}
            className="mt-1.5 w-full rounded-xl border border-border px-3.5 py-2.5 text-xs outline-none focus:border-accent"
          />
        </label>

        {/* In-depth About */}
        <label className="block text-xs font-bold text-primary">
          {locale('Detailed About Section', 'نبذة تفصيلية عنك')}
          <textarea
            rows={4}
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            placeholder={locale('Share your background, achievements, and session approach...', 'شارك خبراتك وإنجازاتك وأسلوبك في الجلسات...')}
            className="mt-1.5 w-full rounded-xl border border-border px-3.5 py-2.5 text-xs outline-none focus:border-accent"
          />
        </label>

        {/* Tags */}
        <label className="block text-xs font-bold text-primary">
          {locale('Specialty Tags (Comma separated)', 'وسوم التخصص (مفصولة بفاصلة)')}
          <input
            value={tagsStr}
            onChange={(e) => setTagsStr(e.target.value)}
            placeholder={locale('e.g. Marketing, Growth, Brand, Content', 'مثال: تسويق، نمو، علامات تجارية، محتوى')}
            className="mt-1.5 w-full rounded-xl border border-border px-3.5 py-2.5 text-xs outline-none focus:border-accent"
          />
        </label>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-[11px] text-muted-foreground">
            {locale(
              'Note: Changes to critical fields (Name, Headline, Bio/Description, Certificates, Categories) are reviewed by an admin before going live.',
              'ملاحظة: التعديلات على الحقول الأساسية (الاسم، المسمى المهني، النبذة، الشهادات، التصنيفات) تخضع لمراجعة الإدارة قبل النشر.'
            )}
          </p>
          <button
            type="submit"
            disabled={saving}
            className="rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-primary shadow-sm hover:bg-accent-hover transition disabled:opacity-50 shrink-0"
          >
            {saving ? locale('Saving changes...', 'جاري الحفظ...') : locale('Save Info Changes', 'حفظ التغييرات')}
          </button>
        </div>
      </form>

      {/* Push Notifications & Mobile Alerts Settings */}
      <div className="pt-2">
        <NotificationSettingsCard />
      </div>

      {/* Saved Confirmation Popup Modal */}
      {saveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={() => setSaveModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-border bg-surface p-6 sm:p-7 shadow-xl space-y-4 text-center animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto grid size-14 place-items-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 size={28} />
            </div>
            <h3 className="text-lg font-bold text-primary">
              {savedPendingReview
                ? locale('Submitted for Admin Review!', 'تم الإرسال لمراجعة الإدارة!')
                : locale('Saved Successfully!', 'تم الحفظ بنجاح!')}
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {savedPendingReview
                ? locale(
                    'Your info has been saved. Private contact and payout updates were applied immediately, while changes to critical profile fields (name, certificates, description, etc.) have been requested and sent to our admin team for review.',
                    'تم حفظ بياناتك. تم تطبيق تحديثات التواصل وطرق استلام الأرباح فوراً، بينما تم إرسال التعديلات الأساسية (الاسم، الشهادات، الوصف، إلخ) لمراجعة الإدارة.'
                  )
                : locale(
                    'Your info changes have been saved and updated successfully.',
                    'تم حفظ وتحديث بياناتك بنجاح.'
                  )}
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="w-full rounded-full bg-primary px-6 py-2.5 text-xs font-bold text-white hover:opacity-95 transition"
              >
                {locale('Done', 'تم')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
