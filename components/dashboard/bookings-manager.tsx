'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { Video, Plus } from 'lucide-react'
import {
  EXTERNAL_BOOKING_SOURCE_OPTIONS,
  getExternalSourceLabel,
  type ExternalBookingSource,
} from '@/lib/services/commission'

export interface BookingDocItem {
  _id: string
  reference?: string
  expertId: string
  serviceId?: string
  serviceTitle?: { en: string; ar: string }
  bookingType?: 'APPOINTMENT' | 'WORKSHOP' | 'WEBINAR'
  registrationType?: 'seat' | 'waitlist' | 'interest'
  clientName: string
  clientEmail: string
  clientPhone?: string
  date: string
  time: string
  durationMinutes: number
  amount?: number
  currency?: string
  acquisitionSource?: 'expert_referral' | 'platform'
  commission?: {
    acquisitionSource: 'expert_referral' | 'platform'
    appliedPercent: number
    grossAmount: number
    platformFeeAmount: number
    expertNetAmount: number
    currency: string
    grossAmountEGP: number
    platformFeeAmountEGP: number
    expertNetAmountEGP: number
  }
  status: string
  deliveryMode?: string
  location?: { city: string; address: string; addressDescription?: string; googleMapsUrl?: string }
  paymentMethod?: string
  isExternalBooking?: boolean
  externalSource?: string
  externalSourceLabel?: string
  paymentStatus?: string
  paymentReceiptUrl?: string
  intakeAnswers?: Array<{ questionId?: string; question: string; type: 'string' | 'pdf' | 'image'; answer: string }>
  adminNotes?: string
  googleMeetLink?: string
  googleCalendarEventLink?: string
  googleCalendarEventId?: string
  googleMeetError?: string
  googleMeetUpdatedAt?: string
  attendanceStatus?: string
  expertAttendanceReport?: { response: 'attended' | 'absent'; submittedAt: string; notes?: string }
  clientAttendanceReport?: { response: 'attended' | 'absent'; submittedAt: string; notes?: string }
  sessionStartAt?: string
  sessionEndAt?: string
  rescheduleToken?: string
  rescheduleCount?: number
  maxRefundPercentageCap?: number
  cancellation?: {
    cancelledAt: string
    cancelledByRole: 'client' | 'expert' | 'admin'
    reason?: string
    policyType: string
    hoursBeforeSession: number
    refundPercentage: number
    refundAmount: number
    currency: string
    paymentMethod?: string
    refundStatus: 'not_required' | 'pending_admin' | 'processed' | 'rejected'
    instapayAddress?: string
    refundReference?: string
    refundAdminNotes?: string
    refundProcessedAt?: string
  }
  createdAt: string
}

interface CalendarConnectionStatus {
  state: 'connected' | 'expired' | 'not_connected' | 'not_configured'
  calendarEmail?: string
  updatedAt?: string
  message: string
}

interface BookingsManagerProps {
  expertId?: string
  isAdmin?: boolean
}

function isSafeHttpsUrl(value?: string): boolean {
  if (!value) return false
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function isSafeReceiptImageUrl(value?: string): boolean {
  if (!value) return false
  if (value.startsWith('data:image/')) return true
  return isSafeHttpsUrl(value)
}

export function BookingsManager({ expertId, isAdmin = false }: BookingsManagerProps) {
  const [bookings, setBookings] = useState<BookingDocItem[]>([])
  const [calendarStatus, setCalendarStatus] = useState<CalendarConnectionStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState<
    'awaiting_verification' | 'confirmed' | 'refund_requests' | 'events' | 'all'
  >('awaiting_verification')
  const [selectedReceipt, setSelectedReceipt] = useState<BookingDocItem | null>(null)
  // Refund processing modal (Admin)
  const [refundModalBooking, setRefundModalBooking] = useState<BookingDocItem | null>(null)
  const [refundReference, setRefundReference] = useState('')
  const [refundAdminNotes, setRefundAdminNotes] = useState('')
  const [processingRefund, setProcessingRefund] = useState(false)

  // Log External / Off-Platform Session Modal (0% Bok Bok fee)
  const [showExternalModal, setShowExternalModal] = useState(false)
  const [savingExternal, setSavingExternal] = useState(false)
  const [expertServices, setExpertServices] = useState<
    Array<{ _id: string; title?: { en: string; ar: string }; durationMinutes?: number; price?: number; currency?: string }>
  >([])
  const [extSource, setExtSource] = useState<ExternalBookingSource>('whatsapp')
  const [extCustomSource, setExtCustomSource] = useState('')
  const [extServiceId, setExtServiceId] = useState('')
  const [extServiceTitle, setExtServiceTitle] = useState('')
  const [extClientName, setExtClientName] = useState('')
  const [extClientPhone, setExtClientPhone] = useState('')
  const [extClientEmail, setExtClientEmail] = useState('')
  const [extDate, setExtDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [extTime, setExtTime] = useState('14:00')
  const [extDuration, setExtDuration] = useState('45')
  const [extAmount, setExtAmount] = useState('')
  const [extCurrency, setExtCurrency] = useState('EGP')
  const [extDeliveryMode, setExtDeliveryMode] = useState<'ONLINE' | 'IN_PERSON'>('ONLINE')
  const [extNotes, setExtNotes] = useState('')

  // Decline / Cancel modal
  const [actionModal, setActionModal] = useState<{
    booking: BookingDocItem
    action: 'reject' | 'cancel'
  } | null>(null)
  const [declineNotes, setDeclineNotes] = useState('')

  // Approval modal (supports automatic Google Calendar Meet generation OR optional manual Meet URL)
  const [approvalBooking, setApprovalBooking] = useState<BookingDocItem | null>(null)
  const [approvalMeetLink, setApprovalMeetLink] = useState('')

  // Manual Add/Edit Meet link modal
  const [meetModalBooking, setMeetModalBooking] = useState<BookingDocItem | null>(null)
  const [viewIntakeBooking, setViewIntakeBooking] = useState<BookingDocItem | null>(null)
  const [newMeetLink, setNewMeetLink] = useState('')
  const [savingMeetLink, setSavingMeetLink] = useState(false)

  // Attendance modal
  const [attendanceModal, setAttendanceModal] = useState<{
    booking: BookingDocItem
    response: 'attended' | 'absent'
  } | null>(null)
  const [attendanceNotes, setAttendanceNotes] = useState('')
  const [submittingAttendance, setSubmittingAttendance] = useState(false)

  // Edit Booking Modal (Admin)
  const [editingBooking, setEditingBooking] = useState<BookingDocItem | null>(null)
  const [editClientName, setEditClientName] = useState('')
  const [editClientEmail, setEditClientEmail] = useState('')
  const [editClientPhone, setEditClientPhone] = useState('')
  const [editDate, setEditDate] = useState('')
  const [editTime, setEditTime] = useState('')
  const [editDuration, setEditDuration] = useState(30)
  const [editAmount, setEditAmount] = useState<number | ''>(0)
  const [editCurrency, setEditCurrency] = useState('EGP')
  const [editStatus, setEditStatus] = useState('confirmed')
  const [editPaymentStatus, setEditPaymentStatus] = useState('paid')
  const [editMeetLink, setEditMeetLink] = useState('')
  const [editAdminNotes, setEditAdminNotes] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)
  const [syncingAll, setSyncingAll] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error'
    text: string
    meetLink?: string
  } | null>(null)

  const loadBookings = useCallback(
    async (refreshCalendar = false) => {
      setLoading(true)
      try {
        const url = new URL('/api/dashboard/bookings', window.location.origin)
        if (expertId) url.searchParams.set('expertId', expertId)
        if (statusFilter === 'events') {
          url.searchParams.set('status', 'all')
          url.searchParams.set('limit', '200')
        } else if (statusFilter !== 'all') {
          url.searchParams.set('status', statusFilter)
        }
        if (isAdmin) {
          url.searchParams.set('includeCalendarStatus', 'true')
          if (refreshCalendar) {
            url.searchParams.set('refreshCalendarStatus', 'true')
          }
        }

        const res = await fetch(url.toString())
        const json = await res.json()
        if (json.success) {
          setBookings(json.data || [])
          if (json.calendarStatus) {
            setCalendarStatus(json.calendarStatus)
          }
        }
      } catch {
        setFeedback({ type: 'error', text: 'Failed to load bookings from server.' })
      } finally {
        setLoading(false)
      }
    },
    [expertId, statusFilter, isAdmin],
  )

  useEffect(() => {
    loadBookings()
  }, [loadBookings])

  const executeBookingAction = async (
    id: string,
    action: 'approve' | 'reject' | 'cancel' | 'generate_meet',
    adminNotes = '',
    googleMeetLink?: string,
  ) => {
    setActionLoadingId(id)
    setFeedback(null)
    try {
      const res = await fetch('/api/dashboard/bookings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          action,
          adminNotes,
          ...(googleMeetLink ? { googleMeetLink } : {}),
        }),
      })
      const json = await res.json()

      if (json.success) {
        setSelectedReceipt(null)
        setActionModal(null)
        setApprovalBooking(null)
        setApprovalMeetLink('')
        setDeclineNotes('')

        if (json.calendarWarning) {
          setFeedback({
            type: 'warning',
            text: json.calendarWarning,
          })
          await loadBookings(true)
        } else {
          setFeedback({
            type: 'success',
            text: json.message || 'Booking updated successfully.',
            meetLink: json.googleMeetLink || undefined,
          })
          await loadBookings(action === 'generate_meet')
        }
      } else {
        setFeedback({
          type: 'error',
          text: json.error || 'Failed to update booking.',
        })
        await loadBookings(true)
      }
    } catch {
      setFeedback({
        type: 'error',
        text: 'Network error while updating booking.',
      })
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleProcessRefund = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!refundModalBooking) return
    setProcessingRefund(true)
    setFeedback(null)
    try {
      const res = await fetch('/api/dashboard/bookings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: refundModalBooking._id,
          action: 'process_refund',
          refundReference: refundReference.trim(),
          adminNotes: refundAdminNotes.trim(),
        }),
      })
      const json = await res.json()
      if (json.success) {
        setRefundModalBooking(null)
        setRefundReference('')
        setRefundAdminNotes('')
        setFeedback({
          type: 'success',
          text: json.message || 'InstaPay refund marked as processed.',
        })
        await loadBookings()
      } else {
        setFeedback({ type: 'error', text: json.error || 'Failed to process refund.' })
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while processing refund.' })
    } finally {
      setProcessingRefund(false)
    }
  }

  const handleSyncAllMissingMeet = async () => {
    setSyncingAll(true)
    setFeedback(null)
    try {
      const res = await fetch('/api/dashboard/bookings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_all_missing_meet' }),
      })
      const json = await res.json()
      if (json.success) {
        setFeedback({
          type: 'success',
          text: json.message || 'Synced missing Google Meet links.',
        })
      } else {
        setFeedback({
          type: 'error',
          text: json.error || 'Could not sync missing Google Meet links.',
        })
      }
      await loadBookings(true)
    } catch {
      setFeedback({
        type: 'error',
        text: 'Network error while syncing Google Meet links.',
      })
    } finally {
      setSyncingAll(false)
    }
  }

  const handleSaveMeetLink = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!meetModalBooking || !newMeetLink.trim()) return

    setSavingMeetLink(true)
    setFeedback(null)
    try {
      const res = await fetch('/api/dashboard/bookings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: meetModalBooking._id,
          action: 'update_meet_link',
          googleMeetLink: newMeetLink.trim(),
        }),
      })
      const json = await res.json()
      if (json.success) {
        setMeetModalBooking(null)
        setNewMeetLink('')
        setFeedback({
          type: 'success',
          text: json.message || 'Google Meet link saved and emailed to attendees.',
          meetLink: json.googleMeetLink || undefined,
        })
        await loadBookings()
      } else {
        setFeedback({
          type: 'error',
          text: json.error || 'Failed to update Google Meet link.',
        })
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Error updating Google Meet link.',
      })
    } finally {
      setSavingMeetLink(false)
    }
  }

  const handleAttendanceSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!attendanceModal) return

    setSubmittingAttendance(true)
    setFeedback(null)
    try {
      const res = await fetch(`/api/bookings/${attendanceModal.booking._id}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          response: attendanceModal.response,
          notes: attendanceNotes.trim() || undefined,
        }),
      })
      const json = await res.json()
      if (json.success) {
        setAttendanceModal(null)
        setAttendanceNotes('')
        setFeedback({
          type: 'success',
          text: json.message || 'Attendance recorded successfully.',
        })
        await loadBookings()
      } else {
        setFeedback({
          type: 'error',
          text: json.error || 'Failed to record attendance.',
        })
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Error submitting attendance.',
      })
    } finally {
      setSubmittingAttendance(false)
    }
  }

  const handleOpenEditBooking = (b: BookingDocItem) => {
    setEditingBooking(b)
    setEditClientName(b.clientName || '')
    setEditClientEmail(b.clientEmail || '')
    setEditClientPhone(b.clientPhone || '')
    setEditDate(b.date || '')
    setEditTime(b.time || '')
    setEditDuration(b.durationMinutes || 30)
    setEditAmount(b.amount ?? 0)
    setEditCurrency(b.currency || 'EGP')
    setEditStatus(b.status || 'confirmed')
    setEditPaymentStatus(b.paymentStatus || 'paid')
    setEditMeetLink(b.googleMeetLink || '')
    setEditAdminNotes(b.adminNotes || '')
  }

  const handleSaveEditBooking = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingBooking) return
    setSavingEdit(true)
    try {
      const res = await fetch('/api/dashboard/bookings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingBooking._id,
          action: 'edit',
          updates: {
            clientName: editClientName.trim(),
            clientEmail: editClientEmail.trim().toLowerCase(),
            clientPhone: editClientPhone.trim(),
            date: editDate,
            time: editTime,
            durationMinutes: Number(editDuration) || 30,
            amount: Number(editAmount) || 0,
            currency: editCurrency,
            status: editStatus,
            paymentStatus: editPaymentStatus,
            googleMeetLink: editMeetLink.trim(),
            adminNotes: editAdminNotes.trim(),
          },
        }),
      })
      const json = await res.json()
      if (json.success) {
        setBookings((prev) =>
          prev.map((b) =>
            b._id === editingBooking._id
              ? {
                ...b,
                clientName: editClientName.trim(),
                clientEmail: editClientEmail.trim().toLowerCase(),
                clientPhone: editClientPhone.trim(),
                date: editDate,
                time: editTime,
                durationMinutes: Number(editDuration) || 30,
                amount: Number(editAmount) || 0,
                currency: editCurrency,
                status: editStatus,
                paymentStatus: editPaymentStatus,
                googleMeetLink: editMeetLink.trim(),
                adminNotes: editAdminNotes.trim(),
              }
              : b,
          ),
        )
        setEditingBooking(null)
        setFeedback({ type: 'success', text: 'Booking details updated successfully.' })
      } else {
        alert(json.error || 'Failed to update booking')
      }
    } catch (err: any) {
      alert(err.message || 'Error updating booking')
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDeleteBooking = async (b: BookingDocItem) => {
    const ref = b.reference || b._id.slice(-6).toUpperCase()
    if (
      !confirm(
        `Are you sure you want to permanently delete booking #${ref} for ${b.clientName}?\n\nThis will remove the booking and cancel its Google Calendar event if one exists.`
      )
    ) {
      return
    }

    try {
      const res = await fetch(`/api/dashboard/bookings?id=${b._id}`, {
        method: 'DELETE',
      })
      const json = await res.json()
      if (json.success) {
        setBookings((prev) => prev.filter((item) => item._id !== b._id))
        setFeedback({ type: 'success', text: `Booking #${ref} deleted successfully.` })
      } else {
        alert(json.error || 'Failed to delete booking')
      }
    } catch (err: any) {
      alert(err.message || 'Error deleting booking')
    }
  }

  const handlePromoteWaitlist = async (booking: BookingDocItem) => {
    setActionLoadingId(booking._id)
    setFeedback(null)
    try {
      const res = await fetch('/api/dashboard/bookings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: booking._id, action: 'promote_waitlist' }),
      })
      const json = await res.json()
      if (json.success) {
        setFeedback({ type: 'success', text: json.message || 'Promoted from waitlist.' })
        await loadBookings()
      } else {
        setFeedback({ type: 'error', text: json.error || 'Failed to promote attendee.' })
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while promoting attendee.' })
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleQuickApproveFreeEvent = async (booking: BookingDocItem) => {
    setActionLoadingId(booking._id)
    setFeedback(null)
    try {
      const res = await fetch('/api/dashboard/bookings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: booking._id, action: 'approve' }),
      })
      const json = await res.json()
      if (json.success) {
        setFeedback({ type: 'success', text: json.message || 'Free event registration approved.' })
        await loadBookings()
      } else {
        setFeedback({ type: 'error', text: json.error || 'Failed to approve registration.' })
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while approving registration.' })
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleExportEventCsv = (eventTitle: string, attendees: BookingDocItem[]) => {
    const header = ['Reference', 'Name', 'Email', 'Phone', 'Status', 'Type', 'Registered At']
    const rows = attendees.map((a) => [
      a.reference || '',
      a.clientName || '',
      a.clientEmail || '',
      a.clientPhone || '',
      a.status || '',
      a.registrationType || 'seat',
      a.createdAt ? new Date(a.createdAt).toISOString() : '',
    ])
    const csv = [header, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${eventTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-roster.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleCopyMeet = async (bookingId: string, link: string) => {
    try {
      await navigator.clipboard.writeText(link)
      setCopiedId(bookingId)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      // Clipboard API unavailable
    }
  }

  const missingMeetCount = bookings.filter(
    (b) => b.status === 'confirmed' && b.deliveryMode !== 'IN_PERSON' && !b.googleMeetLink,
  ).length

  const now = new Date()

  return (
    <div className="space-y-5">
      {/* Admin Google Calendar & Meet Connection Health Banner */}
      {isAdmin && calendarStatus && (
        <div
          className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${calendarStatus.state === 'connected'
            ? 'border-emerald-500/30 bg-emerald-50 text-emerald-950'
            : 'border-amber-500/40 bg-amber-50 text-amber-950'
            }`}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-block size-2.5 rounded-full ${calendarStatus.state === 'connected' ? 'bg-emerald-600' : 'bg-amber-600'
                  }`}
              />
              <p className="text-xs font-extrabold uppercase tracking-wider">
                {calendarStatus.state === 'connected'
                  ? 'Google Calendar & Meet Active'
                  : calendarStatus.state === 'expired'
                    ? 'Google Calendar OAuth Token Expired — Action Required'
                    : 'Google Calendar & Meet Disconnected'}
              </p>
            </div>
            <p className="text-xs leading-relaxed opacity-90">{calendarStatus.message}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {calendarStatus.state === 'connected' && missingMeetCount > 0 && (
              <button
                type="button"
                onClick={handleSyncAllMissingMeet}
                disabled={syncingAll}
                className="rounded-full bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {syncingAll
                  ? 'Generating...'
                  : `Generate Missing Meet Links (${missingMeetCount})`}
              </button>
            )}
            <a
              href="/api/auth/google/connect"
              className={`rounded-full px-4 py-2 text-xs font-bold transition ${calendarStatus.state === 'connected'
                ? 'border border-emerald-700/30 bg-white text-emerald-900 hover:bg-emerald-100'
                : 'bg-[#14243b] text-white hover:bg-[#2855C5] shadow-sm'
                }`}
            >
              {calendarStatus.state === 'connected'
                ? 'Reconnect Account'
                : 'Reconnect Google Calendar & Meet →'}
            </a>
          </div>
        </div>
      )}

      {/* Action Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-semibold ${feedback.type === 'success'
            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
            : feedback.type === 'warning'
              ? 'border-amber-400 bg-amber-50 text-amber-950'
              : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
        >
          <div className="space-y-1">
            <p>{feedback.text}</p>
            {feedback.meetLink && isSafeHttpsUrl(feedback.meetLink) && (
              <p className="font-mono text-[11px]">
                Google Meet:{' '}
                <a
                  href={feedback.meetLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-bold"
                >
                  {feedback.meetLink}
                </a>
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {feedback.type !== 'success' && isAdmin && (
              <a
                href="/api/auth/google/connect"
                className="rounded-full bg-[#14243b] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#2855C5]"
              >
                Reconnect Google →
              </a>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="rounded-full px-2.5 py-1 text-xs font-bold opacity-70 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Header & Tabs */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[#E2E8F0] pb-5">
        <div>
          <h2
            className={`text-2xl font-bold tracking-tight ${isAdmin ? 'text-white' : 'text-[#14243b]'
              }`}
          >
            Bookings &amp; Meetings
          </h2>
          <p className={`text-xs mt-1 ${isAdmin ? 'text-slate-300' : 'text-[#637084]'}`}>
            Manage appointments, Google Meet rooms, InstaPay receipt verification, and session
            attendance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {(!isAdmin || Boolean(expertId)) && (
            <button
              type="button"
              onClick={async () => {
                setShowExternalModal(true)
                if (expertServices.length === 0) {
                  try {
                    const sUrl = expertId
                      ? `/api/dashboard/services?expertId=${expertId}`
                      : '/api/dashboard/services'
                    const res = await fetch(sUrl)
                    const json = await res.json()
                    if (json.success && Array.isArray(json.data)) {
                      setExpertServices(json.data)
                    }
                  } catch {
                    // ignore
                  }
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-accent hover:bg-accent-hover px-4 py-2 text-xs font-bold text-[#14243b] shadow-xs transition cursor-pointer"
            >
              <Plus size={14} />
              <span>Log External Session</span>
            </button>
          )}

          {/* Status Filter Buttons */}
          <div className="flex gap-1.5 rounded-2xl bg-[#F8FAFC] p-1 border border-[#E2E8F0]">
          <button
            type="button"
            onClick={() => setStatusFilter('awaiting_verification')}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${statusFilter === 'awaiting_verification'
              ? 'bg-[#14243b] text-white'
              : 'text-[#637084] hover:text-[#14243b]'
              }`}
          >
            {isAdmin ? 'Awaiting Verification' : 'Pending Bookings'}
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('confirmed')}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${statusFilter === 'confirmed'
              ? 'bg-[#14243b] text-white'
              : 'text-[#637084] hover:text-[#14243b]'
              }`}
          >
            Confirmed
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setStatusFilter('refund_requests')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${statusFilter === 'refund_requests'
                ? 'bg-rose-700 text-white'
                : 'text-rose-700 hover:bg-rose-50'
                }`}
            >
              Refund Requests
            </button>
          )}
          <button
            type="button"
            onClick={() => setStatusFilter('events')}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${statusFilter === 'events'
              ? 'bg-[#14243b] text-white'
              : 'text-[#637084] hover:text-[#14243b]'
              }`}
          >
            Event Roster
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${statusFilter === 'all'
              ? 'bg-[#14243b] text-white'
              : 'text-[#637084] hover:text-[#14243b]'
              }`}
          >
            All Bookings
          </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center text-xs font-semibold text-[#8b94a1]">
          Loading bookings...
        </div>
      ) : statusFilter === 'events' ? (() => {
        const eventBookings = bookings.filter(
          (b) =>
            b.bookingType === 'WORKSHOP' ||
            b.bookingType === 'WEBINAR' ||
            b.reference?.startsWith('EV-'),
        )
        const grouped = new Map<string, { title: string; date: string; time: string; isFree: boolean; items: BookingDocItem[] }>()
        for (const b of eventBookings) {
          const key = b.serviceId || b.serviceTitle?.en || b.reference || b._id
          const existingGroup = grouped.get(key)
          if (existingGroup) {
            existingGroup.items.push(b)
          } else {
            grouped.set(key, {
              title: b.serviceTitle?.en || b.serviceTitle?.ar || 'Workshop / Webinar',
              date: b.date,
              time: b.time,
              isFree: Number(b.amount || 0) <= 0,
              items: [b],
            })
          }
        }
        const groups = Array.from(grouped.entries())

        if (groups.length === 0) {
          return (
            <div className="rounded-3xl border border-dashed border-[#E2E8F0] bg-white p-12 text-center">
              <p className="text-base font-bold text-[#14243b]">No workshop or webinar registrations yet</p>
              <p className="mt-1 text-xs text-[#637084]">
                Registrations, approval requests, and waitlists for your events will appear grouped here.
              </p>
            </div>
          )
        }

        return (
          <div className="space-y-5">
            {groups.map(([groupKey, group]) => {
              const confirmedCount = group.items.filter((i) => i.status === 'confirmed').length
              const pendingCount = group.items.filter((i) => ['pending', 'awaiting_verification', 'awaiting_payment'].includes(i.status)).length
              const waitlistCount = group.items.filter((i) => i.status === 'waitlisted').length
              const canManageGroup = isAdmin || group.isFree

              return (
                <div key={groupKey} className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-[#14243b]">{group.title}</h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${group.isFree ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}
                        >
                          {group.isFree ? 'Free Event' : 'Paid Event'}
                        </span>
                      </div>
                      <p className="text-xs text-[#637084] mt-0.5">
                        {group.date} · {group.time} ·{' '}
                        <strong className="text-emerald-700">{confirmedCount} Confirmed</strong> ·{' '}
                        <strong className="text-amber-700">{pendingCount} Pending</strong> ·{' '}
                        <strong className="text-indigo-700">{waitlistCount} Waitlisted</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleExportEventCsv(group.title, group.items)}
                      className="rounded-full border border-[#d6d0c7] bg-[#F8FAFC] px-4 py-1.5 text-xs font-bold text-[#14243b] hover:bg-[#14243b] hover:text-white transition"
                    >
                      Export CSV ({group.items.length})
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-[11px] uppercase text-[#8b94a1]">
                          <th className="py-2 pr-3">Ref</th>
                          <th className="py-2 pr-3">Attendee</th>
                          <th className="py-2 pr-3">Contact</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f2efe9]">
                        {group.items.map((att) => {
                          const isPending = ['pending', 'awaiting_verification', 'awaiting_payment'].includes(att.status)
                          const isWaitlisted = att.status === 'waitlisted'
                          return (
                            <tr key={att._id} className="hover:bg-[#F8FAFC]/70">
                              <td className="py-2.5 pr-3 font-mono font-bold text-[#14243b]">{att.reference || '—'}</td>
                              <td className="py-2.5 pr-3 font-bold text-[#14243b]">{att.clientName}</td>
                              <td className="py-2.5 pr-3 text-[#637084]">
                                <div>{att.clientEmail}</div>
                                {att.clientPhone && <div className="text-[11px]">{att.clientPhone}</div>}
                              </td>
                              <td className="py-2.5 pr-3">
                                <span
                                  className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${att.status === 'confirmed'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : isWaitlisted
                                        ? 'bg-indigo-100 text-indigo-800'
                                        : isPending
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-slate-100 text-slate-600'
                                    }`}
                                >
                                  {att.status === 'waitlisted' && att.registrationType === 'interest'
                                    ? 'notify list'
                                    : att.status}
                                </span>
                              </td>
                              <td className="py-2.5 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {canManageGroup && isPending && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={actionLoadingId === att._id}
                                        onClick={() => handleQuickApproveFreeEvent(att)}
                                        className="rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                      >
                                        Approve
                                      </button>
                                      {isAdmin && (
                                        <button
                                          type="button"
                                          disabled={actionLoadingId === att._id}
                                          onClick={() => {
                                            setActionModal({ booking: att, action: 'reject' })
                                            setDeclineNotes('')
                                          }}
                                          className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                                        >
                                          Reject
                                        </button>
                                      )}
                                    </>
                                  )}
                                  {canManageGroup && isWaitlisted && (
                                    <button
                                      type="button"
                                      disabled={actionLoadingId === att._id}
                                      onClick={() => handlePromoteWaitlist(att)}
                                      className="rounded-full bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                                    >
                                      Promote Seat
                                    </button>
                                  )}
                                  {!canManageGroup && isPending && (
                                    <span className="text-[11px] text-[#8b94a1] italic">
                                      {att.status === 'awaiting_payment' ? 'Awaiting payment' : 'Admin verification'}
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            })}
          </div>
        )
      })() : bookings.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#E2E8F0] bg-white p-12 text-center">
          <p className="text-base font-bold text-[#14243b]">No bookings found</p>
          <p className="mt-1 text-xs text-[#637084]">
            {statusFilter === 'awaiting_verification'
              ? 'No pending bookings or receipts waiting for verification right now.'
              : 'No appointments match the selected filter.'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-[#E2E8F0] bg-white shadow-sm">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#F1F5F9] bg-[#F8FAFC] text-[#8b94a1]">
                <th className="py-3.5 px-4 font-semibold">Ref</th>
                <th className="py-3.5 px-4 font-semibold">Client</th>
                <th className="py-3.5 px-4 font-semibold">Service</th>
                <th className="py-3.5 px-4 font-semibold">Session Date</th>
                <th className="py-3.5 px-4 font-semibold">Price</th>
                <th className="py-3.5 px-4 font-semibold">Google Meet</th>
                <th className="py-3.5 px-4 font-semibold">Attendance</th>
                <th className="py-3.5 px-4 font-semibold">Status</th>
                <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {bookings.map((b) => {
                const isRowLoading = actionLoadingId === b._id
                const isOnline = b.deliveryMode !== 'IN_PERSON'
                const isConfirmed = b.status === 'confirmed'
                const hasSafeMeetLink = isSafeHttpsUrl(b.googleMeetLink)
                const hasSafeCalLink = isSafeHttpsUrl(b.googleCalendarEventLink)
                const hasSafeReceiptUrl = isSafeReceiptImageUrl(b.paymentReceiptUrl)
                const sessionStart = b.sessionStartAt
                  ? new Date(b.sessionStartAt)
                  : new Date(`${b.date}T${b.time}`)
                const sessionEnd = b.sessionEndAt
                  ? new Date(b.sessionEndAt)
                  : new Date(sessionStart.getTime() + (b.durationMinutes || 45) * 60 * 1000)
                const sessionEnded = now >= sessionEnd
                const msUntilStart = sessionStart.getTime() - now.getTime()
                const isMeetUnlockedForExpert =
                  isAdmin || (msUntilStart <= 15 * 60 * 1000 && !sessionEnded)

                return (
                  <tr key={b._id} className="hover:bg-[#F8FAFC]/60">
                    <td className="py-3.5 px-4 font-mono font-bold text-[#14243b]">
                      {b.reference || b._id.slice(-6).toUpperCase()}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-[#14243b]">{b.clientName}</p>
                      {isAdmin && (
                        <>
                          <p className="text-[11px] text-[#8b94a1]">{b.clientEmail}</p>
                          {b.clientPhone && (
                            <p className="text-[10px] text-[#637084]">{b.clientPhone}</p>
                          )}
                        </>
                      )}
                      {Array.isArray(b.intakeAnswers) && b.intakeAnswers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setViewIntakeBooking(b)}
                          className="mt-1 inline-flex items-center gap-1 rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[10px] font-bold text-blue-700 hover:bg-blue-100 transition shadow-2xs"
                        >
                          <span>Intake Answers ({b.intakeAnswers.length})</span>
                        </button>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-[#14243b]">
                      {b.serviceTitle?.en || 'General Session'}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-[#637084]">
                      {b.date} at <strong>{b.time}</strong> ({b.durationMinutes}m)
                    </td>
                    <td className="py-3.5 px-4 font-bold text-[#14243b]">
                      <div>{b.amount ? `${b.amount} ${b.currency || 'EGP'}` : '—'}</div>
                      {b.isExternalBooking || b.paymentMethod === 'external' ? (
                        <div className="mt-1 space-y-0.5">
                          <span className="inline-block rounded-md px-1.5 py-0.5 text-[9px] font-bold bg-secondary border border-accent/40 text-[#14243b]">
                            External · {getExternalSourceLabel(b.externalSource, b.externalSourceLabel, 'en')} (0% Fee)
                          </span>
                          {b.commission && (
                            <p className="text-[10px] font-semibold text-[#637084]">
                              {isAdmin
                                ? `Fee: 0 EGP · Expert Net: ${b.commission.expertNetAmountEGP} EGP`
                                : `Your Net: ${b.commission.expertNetAmount} ${b.commission.currency}`}
                            </p>
                          )}
                        </div>
                      ) : b.amount && b.amount > 0 ? (
                        <div className="mt-1 space-y-0.5">
                          <span
                            className={`inline-block rounded-md px-1.5 py-0.5 text-[9px] font-bold ${
                              (b.commission?.acquisitionSource || b.acquisitionSource) === 'expert_referral'
                                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                                : 'bg-[#F1F5F9] border border-[#E2E8F0] text-[#637084]'
                            }`}
                          >
                            {(b.commission?.acquisitionSource || b.acquisitionSource) === 'expert_referral'
                              ? `Direct Link (${b.commission?.appliedPercent ?? 10}%)`
                              : `Marketplace (${b.commission?.appliedPercent ?? 20}%)`}
                          </span>
                          {b.commission && (
                            <p className="text-[10px] font-semibold text-[#637084]">
                              {isAdmin
                                ? `Fee: ${b.commission.platformFeeAmountEGP} EGP · Net: ${b.commission.expertNetAmountEGP} EGP`
                                : `Your Net: ${b.commission.expertNetAmount} ${b.commission.currency}`}
                            </p>
                          )}
                        </div>
                      ) : null}
                    </td>

                    {/* Google Meet Column */}
                    <td className="py-3.5 px-4">
                      {isOnline ? (
                        hasSafeMeetLink ? (
                          isMeetUnlockedForExpert ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <a
                                href={isAdmin ? b.googleMeetLink : `/api/bookings/${b._id}/join`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                                title={isAdmin ? b.googleMeetLink : 'Join Google Meet'}
                              >
                                <Video size={11} />
                                <span>Join Meet ↗</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => handleCopyMeet(b._id, b.googleMeetLink!)}
                                className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-bold text-[#14243b] hover:bg-[#E2E8F0]"
                              >
                                {copiedId === b._id ? 'Copied ✓' : 'Copy'}
                              </button>
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMeetModalBooking(b)
                                    setNewMeetLink(b.googleMeetLink || '')
                                  }}
                                  className="text-[10px] text-[#8b94a1] hover:text-[#14243b] underline font-bold"
                                >
                                  Edit
                                </button>
                              )}
                              {isAdmin && hasSafeCalLink && (
                                <a
                                  href={b.googleCalendarEventLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[10px] font-semibold text-[#2855C5] hover:underline"
                                >
                                  Calendar ↗
                                </a>
                              )}
                            </div>
                          ) : sessionEnded ? (
                            <span className="text-[10px] text-[#8b94a1]">Session ended</span>
                          ) : (
                            <span className="inline-block rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-900">
                              Unlocks 15m before session
                            </span>
                          )
                        ) : isConfirmed ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                Missing Meet
                              </span>
                              <button
                                type="button"
                                onClick={() => executeBookingAction(b._id, 'generate_meet')}
                                disabled={isRowLoading}
                                className="rounded-full bg-[#2855C5] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#14243b] disabled:opacity-50"
                              >
                                {isRowLoading ? 'Creating...' : '+ Generate Meet'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMeetModalBooking(b)
                                  setNewMeetLink('')
                                }}
                                className="text-[10px] font-bold text-[#637084] underline hover:text-[#14243b]"
                              >
                                Set URL
                              </button>
                            </div>
                            {b.googleMeetError && (
                              <p className="max-w-xs text-[10px] text-rose-600 leading-snug">
                                {b.googleMeetError}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-[#8b94a1]">Created on approval</span>
                            <button
                              type="button"
                              onClick={() => {
                                setMeetModalBooking(b)
                                setNewMeetLink(b.googleMeetLink || '')
                              }}
                              className="text-[10px] font-bold text-[#637084] underline hover:text-[#14243b]"
                            >
                              Set URL
                            </button>
                          </div>
                        )
                      ) : (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 border border-neutral-200 px-2 py-0.5 text-[10px] font-bold text-neutral-800">
                            In-Person
                          </span>
                          {b.location?.address && (
                            <p className="text-[11px] text-[#14243b] font-medium truncate max-w-[180px]" title={b.location.address}>
                              {b.location.address}
                              {b.location.city ? `, ${b.location.city}` : ''}
                            </p>
                          )}
                          {b.location?.googleMapsUrl && (
                            <a
                              href={b.location.googleMapsUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] text-[#2855C5] font-semibold hover:underline block"
                            >
                              Maps ↗
                            </a>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Attendance Column */}
                    <td className="py-3.5 px-4">
                      {isConfirmed ? (
                        b.attendanceStatus === 'completed' ? (
                          <span className="inline-block rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                            Completed
                          </span>
                        ) : b.attendanceStatus === 'disputed' ? (
                          <span className="inline-block rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 text-[10px] font-bold">
                            Disputed
                          </span>
                        ) : b.attendanceStatus === 'client_absent' ? (
                          <span className="inline-block rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                            Client Absent
                          </span>
                        ) : b.attendanceStatus === 'expert_absent' ? (
                          <span className="inline-block rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 text-[10px] font-bold">
                            Expert Absent
                          </span>
                        ) : sessionEnded ? (
                          <div className="flex items-center gap-1">
                            {b.expertAttendanceReport ? (
                              <span className="text-[10px] text-[#8b94a1] font-semibold">
                                {b.expertAttendanceReport.response === 'attended'
                                  ? '✓ You Attended'
                                  : '✕ You Marked Absent'}
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAttendanceNotes('')
                                    setAttendanceModal({ booking: b, response: 'attended' })
                                  }}
                                  title="Confirm session took place"
                                  className="rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold hover:bg-emerald-600 hover:text-white"
                                >
                                  ✓ Attended
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAttendanceNotes('')
                                    setAttendanceModal({ booking: b, response: 'absent' })
                                  }}
                                  title="Report client no-show"
                                  className="rounded-full bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 text-[10px] font-bold hover:bg-rose-600 hover:text-white"
                                >
                                  ✕ No-show
                                </button>
                              </>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10px] text-[#8b94a1]">Pending session</span>
                        )
                      ) : (
                        <span className="text-[10px] text-[#8b94a1]">—</span>
                      )}
                    </td>

                    {/* Booking Status Column */}
                    <td className="py-3.5 px-4">
                      <div className="space-y-1">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${b.status === 'confirmed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : b.status === 'awaiting_payment'
                              ? 'bg-amber-100 text-amber-800'
                              : b.status === 'awaiting_verification'
                                ? 'bg-amber-100 text-amber-800'
                                : b.status === 'rejected'
                                  ? 'bg-red-100 text-red-800'
                                  : 'bg-neutral-100 text-neutral-700'
                            }`}
                        >
                          {b.status === 'awaiting_payment'
                            ? 'Awaiting Payment'
                            : b.status === 'awaiting_verification'
                              ? 'Awaiting Verification'
                              : b.status === 'confirmed'
                                ? 'Confirmed'
                                : b.status === 'rejected'
                                  ? 'Declined'
                                  : b.status}
                        </span>
                        {b.cancellation?.refundStatus === 'pending_admin' && (
                          <div className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1 leading-tight">
                            InstaPay Refund: {b.cancellation.refundAmount} {b.cancellation.currency || b.currency || 'EGP'} ({b.cancellation.refundPercentage}%)
                            {b.cancellation.instapayAddress && (
                              <span className="block font-mono text-[9px] text-rose-800 mt-0.5">
                                To: {b.cancellation.instapayAddress}
                              </span>
                            )}
                          </div>
                        )}
                        {b.cancellation?.refundStatus === 'processed' && (
                          <div className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-0.5">
                            Refunded: {b.cancellation.refundAmount} {b.cancellation.currency || b.currency || 'EGP'}
                          </div>
                        )}
                        {(b.rescheduleCount || 0) > 0 && (
                          <div className="text-[10px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-lg px-2 py-0.5">
                            Rescheduled {b.rescheduleCount}/2
                            {typeof b.maxRefundPercentageCap === 'number' && b.maxRefundPercentageCap < 100 && (
                              <span className="text-amber-800 font-bold"> · Cap {b.maxRefundPercentageCap}%</span>
                            )}
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Actions Column */}
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {isAdmin && b.cancellation?.refundStatus === 'pending_admin' && (
                          <button
                            type="button"
                            onClick={() => {
                              setRefundReference('')
                              setRefundAdminNotes('')
                              setRefundModalBooking(b)
                            }}
                            className="rounded-full bg-rose-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-rose-700 transition"
                          >
                            Process Refund
                          </button>
                        )}
                        {b.rescheduleToken && (
                          <Link
                            href={`/bookings/${b._id}?token=${b.rescheduleToken}`}
                            target="_blank"
                            className="rounded-full bg-[#F1F5F9] px-2.5 py-1 text-[10px] font-bold text-[#14243b] hover:bg-[#E2E8F0]"
                          >
                            Hub ↗
                          </Link>
                        )}
                        {hasSafeReceiptUrl && (
                          <button
                            type="button"
                            onClick={() => setSelectedReceipt(b)}
                            className="rounded-full bg-[#F1F5F9] px-2.5 py-1 text-[10px] font-bold text-[#14243b] hover:bg-[#E2E8F0]"
                          >
                            Receipt
                          </button>
                        )}
                        {['awaiting_verification', 'pending', 'awaiting_payment'].includes(
                          b.status,
                        ) && (
                            <>
                              {b.status === 'awaiting_payment' ? (
                                <>
                                  <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-200">
                                    Awaiting Payment
                                  </span>
                                  {isAdmin && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setApprovalMeetLink(b.googleMeetLink || '')
                                        setApprovalBooking(b)
                                      }}
                                      disabled={isRowLoading}
                                      className="rounded-full bg-emerald-600 px-3 py-1 text-[10px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition cursor-pointer"
                                      title="Mark as paid and confirm appointment"
                                    >
                                      Mark Paid
                                    </button>
                                  )}
                                </>
                              ) : isAdmin ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setApprovalMeetLink(b.googleMeetLink || '')
                                    setApprovalBooking(b)
                                  }}
                                  disabled={isRowLoading}
                                  className="rounded-full bg-[#14243b] px-3 py-1 text-[10px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  Approve
                                </button>
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-200">
                                  Awaiting Admin Review
                                </span>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeclineNotes('')
                                    setActionModal({ booking: b, action: 'reject' })
                                  }}
                                  disabled={isRowLoading}
                                  className="rounded-full px-2 py-1 text-[10px] font-bold text-red-600 hover:bg-red-50 disabled:opacity-50"
                                >
                                  Decline
                                </button>
                              )}
                            </>
                          )}
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenEditBooking(b)}
                              className="rounded-full bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-1 text-[10px] font-bold hover:bg-blue-600 hover:text-white transition cursor-pointer"
                              title="Edit booking data"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBooking(b)}
                              className="rounded-full bg-rose-50 text-rose-700 border border-rose-200 px-2 py-1 text-[10px] font-bold hover:bg-rose-600 hover:text-white transition cursor-pointer"
                              title="Delete booking"
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* MODAL 1: Add / Edit Google Meet Link */}
      {meetModalBooking && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 text-[#14243b] shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#14243b]">Google Meet Link</h3>
                <p className="text-[11px] text-[#8b94a1]">
                  Reference #
                  {meetModalBooking.reference || meetModalBooking._id.slice(-6).toUpperCase()} —{' '}
                  {meetModalBooking.clientName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMeetModalBooking(null)}
                className="size-7 rounded-full bg-[#F1F5F9] text-xs font-bold text-[#637084] hover:bg-[#E2E8F0]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveMeetLink} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#14243b] mb-1">
                  Google Meet Room URL
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://meet.google.com/xxx-yyyy-zzz"
                  value={newMeetLink}
                  onChange={(e) => setNewMeetLink(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#14243b] outline-none focus:border-[#2855C5]"
                />
                <p className="mt-1 text-[10px] text-[#8b94a1]">
                  If this booking is confirmed, both client and expert will receive an email update
                  with this joining link.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setMeetModalBooking(null)}
                  className="rounded-full px-4 py-2 text-xs font-bold text-[#637084] hover:bg-[#F1F5F9]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMeetLink}
                  className="rounded-full bg-[#14243b] px-5 py-2 text-xs font-bold text-white hover:bg-[#2855C5] disabled:opacity-50"
                >
                  {savingMeetLink ? 'Saving...' : 'Save & Notify Parties'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Approve Booking Confirmation (Auto Google Meet + Optional Override) */}
      {approvalBooking && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 text-[#14243b] shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#14243b]">
                  {approvalBooking.status === 'awaiting_payment'
                    ? 'Mark Booking as Paid & Confirm'
                    : 'Confirm Booking & Create Google Meet'}
                </h3>
                <p className="text-[11px] text-[#8b94a1]">
                  Reference #
                  {approvalBooking.reference || approvalBooking._id.slice(-6).toUpperCase()} —{' '}
                  {approvalBooking.clientName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApprovalBooking(null)}
                className="size-7 rounded-full bg-[#F1F5F9] text-xs font-bold text-[#637084] hover:bg-[#E2E8F0]"
              >
                ✕
              </button>
            </div>

            <div className="rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 text-xs space-y-2">
              <div className="flex justify-between gap-2">
                <span className="text-[#8b94a1]">Client:</span>
                <span className="font-bold text-[#14243b] text-right">
                  {approvalBooking.clientName} ({approvalBooking.clientEmail})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#8b94a1]">Scheduled Session:</span>
                <span className="font-bold text-[#14243b]">
                  {approvalBooking.date} at {approvalBooking.time}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#8b94a1]">Amount:</span>
                <span className="font-bold text-[#14243b]">
                  {approvalBooking.amount} {approvalBooking.currency || 'EGP'}
                </span>
              </div>
            </div>

            {approvalBooking.deliveryMode !== 'IN_PERSON' && (
              <div>
                <label className="block text-xs font-bold text-[#14243b] mb-1">
                  Custom Google Meet URL (Optional — leave blank to auto-generate)
                </label>
                <input
                  type="url"
                  placeholder="Leave empty to auto-create via Google Calendar OAuth"
                  value={approvalMeetLink}
                  onChange={(e) => setApprovalMeetLink(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#14243b] outline-none focus:border-[#2855C5]"
                />
                <p className="mt-1 text-[10px] text-[#8b94a1]">
                  Leaving this blank automatically creates a Google Calendar event + Google Meet
                  link and emails both the client and expert.
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setApprovalBooking(null)}
                className="rounded-full px-4 py-2 text-xs font-bold text-[#637084] hover:bg-[#F1F5F9]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionLoadingId === approvalBooking._id}
                onClick={() =>
                  executeBookingAction(
                    approvalBooking._id,
                    'approve',
                    '',
                    approvalMeetLink.trim() || undefined,
                  )
                }
                className="rounded-full bg-emerald-600 px-6 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {actionLoadingId === approvalBooking._id
                  ? 'Processing...'
                  : approvalBooking.status === 'awaiting_payment'
                    ? 'Mark as Paid & Confirm'
                    : 'Confirm & Generate Meet'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Decline / Cancel Booking Modal */}
      {actionModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 text-[#14243b] shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <h3 className="text-base font-bold">
                {actionModal.action === 'reject'
                  ? 'Decline Booking / Receipt'
                  : 'Cancel Booking'}
              </h3>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="size-7 rounded-full bg-[#F1F5F9] text-xs font-bold text-[#637084] hover:bg-[#E2E8F0]"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-[#637084] leading-relaxed">
              Provide an optional reason for{' '}
              {actionModal.action === 'reject' ? 'declining' : 'cancelling'} booking{' '}
              <strong>
                {actionModal.booking.reference ||
                  actionModal.booking._id.slice(-6).toUpperCase()}
              </strong>
              :
            </p>

            <textarea
              rows={3}
              value={declineNotes}
              onChange={(e) => setDeclineNotes(e.target.value)}
              placeholder="Optional notes or reason..."
              className="w-full rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#14243b] outline-none focus:border-[#2855C5]"
            />

            <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] pt-4">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="rounded-full px-4 py-2 text-xs font-bold text-[#637084] hover:bg-[#F1F5F9]"
              >
                Back
              </button>
              <button
                type="button"
                disabled={actionLoadingId === actionModal.booking._id}
                onClick={() =>
                  executeBookingAction(
                    actionModal.booking._id,
                    actionModal.action,
                    declineNotes.trim(),
                  )
                }
                className="rounded-full bg-red-600 px-5 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {actionLoadingId === actionModal.booking._id
                  ? 'Processing...'
                  : actionModal.action === 'reject'
                    ? 'Decline Booking'
                    : 'Cancel Booking'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Session Attendance Modal */}
      {attendanceModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleAttendanceSubmit}
            className="w-full max-w-md rounded-3xl bg-white p-6 text-[#14243b] shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <h3 className="text-base font-bold">
                {attendanceModal.response === 'attended'
                  ? 'Confirm Session Completion'
                  : 'Report Client No-Show'}
              </h3>
              <button
                type="button"
                onClick={() => setAttendanceModal(null)}
                className="size-7 rounded-full bg-[#F1F5F9] text-xs font-bold text-[#637084] hover:bg-[#E2E8F0]"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-[#637084] leading-relaxed">
              {attendanceModal.response === 'attended'
                ? `Confirm that session ${attendanceModal.booking.reference || ''} with ${attendanceModal.booking.clientName} took place.`
                : `Report that ${attendanceModal.booking.clientName} did not attend session ${attendanceModal.booking.reference || ''}.`}
            </p>

            <textarea
              rows={3}
              value={attendanceNotes}
              onChange={(e) => setAttendanceNotes(e.target.value)}
              placeholder={
                attendanceModal.response === 'attended'
                  ? 'Optional session completion notes...'
                  : 'Reason or notes regarding client absence...'
              }
              className="w-full rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#14243b] outline-none focus:border-[#2855C5]"
            />

            <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] pt-4">
              <button
                type="button"
                onClick={() => setAttendanceModal(null)}
                className="rounded-full px-4 py-2 text-xs font-bold text-[#637084] hover:bg-[#F1F5F9]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingAttendance}
                className={`rounded-full px-5 py-2 text-xs font-bold text-white disabled:opacity-50 ${attendanceModal.response === 'attended'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
                  }`}
              >
                {submittingAttendance ? 'Saving...' : 'Submit Attendance'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 5: InstaPay Receipt Preview Modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 text-[#14243b] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#14243b]">InstaPay Receipt</h3>
                <p className="text-[11px] text-[#8b94a1]">
                  Reference #
                  {selectedReceipt.reference || selectedReceipt._id.slice(-6).toUpperCase()} —{' '}
                  {selectedReceipt.clientName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="size-7 rounded-full bg-[#F1F5F9] text-xs font-bold text-[#637084] hover:bg-[#E2E8F0]"
              >
                ✕
              </button>
            </div>

            <div className="my-4 max-h-[60vh] overflow-y-auto rounded-2xl bg-[#F8FAFC] p-2 border border-[#E2E8F0] text-center">
              {isSafeReceiptImageUrl(selectedReceipt.paymentReceiptUrl) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={selectedReceipt.paymentReceiptUrl}
                  alt="InstaPay Transfer Receipt"
                  className="mx-auto rounded-xl max-h-[50vh] object-contain"
                />
              ) : (
                <p className="py-12 text-xs text-[#8b94a1]">No valid image file available</p>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-4">
              <span className="text-xs font-bold text-[#14243b]">
                Amount: {selectedReceipt.amount} {selectedReceipt.currency || 'EGP'}
              </span>
              <div className="flex items-center gap-2">
                {isAdmin &&
                ['awaiting_verification', 'pending', 'awaiting_payment'].includes(
                  selectedReceipt.status,
                ) ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedReceipt
                        setSelectedReceipt(null)
                        setDeclineNotes('')
                        setActionModal({ booking: target, action: 'reject' })
                      }}
                      className="rounded-full px-4 py-2 text-xs font-bold text-red-600 hover:bg-red-50"
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      disabled={actionLoadingId === selectedReceipt._id}
                      onClick={() => executeBookingAction(selectedReceipt._id, 'approve')}
                      className="rounded-full bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {actionLoadingId === selectedReceipt._id
                        ? 'Approving...'
                        : 'Approve & Create Meet'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedReceipt(null)}
                    className="rounded-full bg-[#14243b] px-5 py-2 text-xs font-bold text-white"
                  >
                    Close
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4.5: View Client Intake Answers & Files */}
      {viewIntakeBooking && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-3xl bg-white p-6 sm:p-7 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#14243b]">
                  Client Intake Form &amp; Files
                </h3>
                <p className="text-xs text-[#637084]">
                  {viewIntakeBooking.clientName} — #{viewIntakeBooking.reference || viewIntakeBooking._id.slice(-6).toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewIntakeBooking(null)}
                className="size-8 rounded-full bg-[#F1F5F9] text-xs font-bold text-[#637084] hover:bg-[#E2E8F0]"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              {viewIntakeBooking.intakeAnswers?.map((ans, idx) => (
                <div key={idx} className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2">
                  <p className="text-xs font-bold text-[#14243b]">
                    <span className="text-[#8b94a1] mr-1">Q{idx + 1}:</span>
                    {ans.question}
                  </p>
                  {ans.type === 'pdf' ? (
                    ans.answer ? (
                      <a
                        href={ans.answer}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-1.5 text-xs font-bold text-indigo-800 hover:underline"
                      >
                        Open Client PDF Document ↗
                      </a>
                    ) : (
                      <span className="text-xs text-[#8b94a1] italic">No file uploaded</span>
                    )
                  ) : ans.type === 'image' ? (
                    ans.answer ? (
                      <div className="space-y-2">
                        <a href={ans.answer} target="_blank" rel="noreferrer" className="block">
                          <img
                            src={ans.answer}
                            alt="Client upload"
                            className="max-h-48 rounded-xl border border-[#E2E8F0] object-cover"
                          />
                        </a>
                        <a
                          href={ans.answer}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-bold text-[#2855C5] hover:underline"
                        >
                          View Full Image ↗
                        </a>
                      </div>
                    ) : (
                      <span className="text-xs text-[#8b94a1] italic">No image uploaded</span>
                    )
                  ) : (
                    <p className="text-xs text-[#14243b] whitespace-pre-line bg-white p-2.5 rounded-xl border border-[#E2E8F0]">
                      {ans.answer || '—'}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setViewIntakeBooking(null)}
                className="rounded-full bg-[#14243b] px-5 py-2 text-xs font-bold text-white hover:bg-[#2855C5]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Edit Booking Record (Admin) */}
      {editingBooking && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-150">
          <form
            onSubmit={handleSaveEditBooking}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-6 text-[#14243b] shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#14243b]">Edit Booking Record</h3>
                <p className="text-[11px] text-[#8b94a1]">
                  Reference #{editingBooking.reference || editingBooking._id.slice(-6).toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBooking(null)}
                className="size-7 rounded-full bg-[#F1F5F9] text-xs font-bold text-[#637084] hover:bg-[#E2E8F0]"
              >
                ✕
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold text-[#14243b]">Client Name *</label>
                <input
                  type="text"
                  required
                  value={editClientName}
                  onChange={(e) => setEditClientName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border bg-neutral-50 px-3 py-2 text-xs text-[#14243b] outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#14243b]">Client Email *</label>
                <input
                  type="email"
                  required
                  value={editClientEmail}
                  onChange={(e) => setEditClientEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border bg-neutral-50 px-3 py-2 text-xs text-[#14243b] outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#14243b]">Client Phone</label>
                <input
                  type="text"
                  value={editClientPhone}
                  onChange={(e) => setEditClientPhone(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border bg-neutral-50 px-3 py-2 text-xs text-[#14243b] outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#14243b]">Booking Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border bg-neutral-50 px-3 py-2 text-xs font-semibold text-[#14243b] outline-none focus:border-primary"
                >
                  <option value="confirmed">Confirmed</option>
                  <option value="completed">Completed</option>
                  <option value="awaiting_verification">Awaiting Verification</option>
                  <option value="pending">Pending</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-[#14243b]">Date</label>
                <input
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border bg-neutral-50 px-3 py-2 text-xs text-[#14243b] outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#14243b]">Time</label>
                <input
                  type="time"
                  required
                  value={editTime}
                  onChange={(e) => setEditTime(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border bg-neutral-50 px-3 py-2 text-xs text-[#14243b] outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#14243b]">Duration (minutes)</label>
                <input
                  type="number"
                  min="5"
                  step="5"
                  value={editDuration}
                  onChange={(e) => setEditDuration(parseInt(e.target.value) || 30)}
                  className="mt-1 w-full rounded-xl border border-border bg-neutral-50 px-3 py-2 text-xs text-[#14243b] outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#14243b]">Amount & Currency</label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                    className="flex-1 rounded-xl border border-border bg-neutral-50 px-3 py-2 text-xs text-[#14243b] outline-none focus:border-primary"
                  />
                  <select
                    value={editCurrency}
                    onChange={(e) => setEditCurrency(e.target.value)}
                    className="w-24 rounded-xl border border-border bg-neutral-50 px-2 py-2 text-xs font-semibold text-[#14243b] outline-none focus:border-primary"
                  >
                    <option value="EGP">EGP</option>
                    <option value="USD">USD</option>
                    <option value="SAR">SAR</option>
                    <option value="AED">AED</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#14243b]">Payment Status</label>
                <select
                  value={editPaymentStatus}
                  onChange={(e) => setEditPaymentStatus(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border bg-neutral-50 px-3 py-2 text-xs font-semibold text-[#14243b] outline-none focus:border-primary"
                >
                  <option value="paid">Paid</option>
                  <option value="pending">Pending</option>
                  <option value="refunded">Refunded</option>
                  <option value="failed">Failed</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-[#14243b]">Google Meet Link</label>
                <input
                  type="url"
                  placeholder="https://meet.google.com/..."
                  value={editMeetLink}
                  onChange={(e) => setEditMeetLink(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border bg-neutral-50 px-3 py-2 text-xs text-[#14243b] outline-none focus:border-primary font-mono"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#14243b]">Admin Internal Notes</label>
              <textarea
                rows={2}
                placeholder="Optional notes for admin records..."
                value={editAdminNotes}
                onChange={(e) => setEditAdminNotes(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-neutral-50 p-3 text-xs text-[#14243b] outline-none focus:border-primary resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] pt-4">
              <button
                type="button"
                onClick={() => setEditingBooking(null)}
                disabled={savingEdit}
                className="rounded-full border border-border bg-surface px-4 py-2 text-xs font-bold text-muted-foreground hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-full bg-[#14243b] px-6 py-2 text-xs font-bold text-white hover:bg-[#1f3654] transition disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Process InstaPay Refund Modal */}
      {refundModalBooking && refundModalBooking.cancellation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleProcessRefund}
            className="w-full max-w-md rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#14243b]">Process InstaPay Refund</h3>
                <p className="text-[11px] text-[#637084]">
                  Ref #{refundModalBooking.reference || refundModalBooking._id.slice(-6).toUpperCase()} ·{' '}
                  {refundModalBooking.clientName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRefundModalBooking(null)}
                className="rounded-full px-2.5 py-1 text-xs font-bold text-[#637084] hover:bg-neutral-100"
              >
                ✕
              </button>
            </div>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 space-y-1.5 text-xs text-rose-950">
              <div className="flex items-center justify-between font-bold">
                <span>Refund Amount Due:</span>
                <span className="text-sm font-black">
                  {refundModalBooking.cancellation.refundAmount}{' '}
                  {refundModalBooking.cancellation.currency || refundModalBooking.currency || 'EGP'} (
                  {refundModalBooking.cancellation.refundPercentage}%)
                </span>
              </div>
              <p className="text-[11px] text-rose-900">
                Policy: <strong>{refundModalBooking.cancellation.policyType}</strong> (
                {Math.floor(refundModalBooking.cancellation.hoursBeforeSession)}h before session)
              </p>
              <p className="text-[11px] text-rose-900">
                Client Contact: {refundModalBooking.clientEmail}
                {refundModalBooking.clientPhone ? ` · ${refundModalBooking.clientPhone}` : ''}
              </p>
              {refundModalBooking.cancellation.instapayAddress && (
                <p className="text-[11px] font-bold text-rose-950">
                  Client InstaPay Address/Phone:{' '}
                  <span className="font-mono">{refundModalBooking.cancellation.instapayAddress}</span>
                </p>
              )}
              {refundModalBooking.cancellation.reason && (
                <p className="text-[11px] text-rose-900">
                  Cancellation Reason: {refundModalBooking.cancellation.reason}
                </p>
              )}
            </div>

            <div>
              <label className="text-xs font-bold text-[#14243b]">
                InstaPay Transfer Reference (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. IPN-98432100"
                value={refundReference}
                onChange={(e) => setRefundReference(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-neutral-50 px-3 py-2 text-xs text-[#14243b] outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#14243b]">Admin Notes (Optional)</label>
              <textarea
                rows={2}
                placeholder="Optional note to include in the refund confirmation email..."
                value={refundAdminNotes}
                onChange={(e) => setRefundAdminNotes(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-neutral-50 p-3 text-xs text-[#14243b] outline-none focus:border-primary resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] pt-4">
              <button
                type="button"
                onClick={() => setRefundModalBooking(null)}
                disabled={processingRefund}
                className="rounded-full border border-border bg-surface px-4 py-2 text-xs font-bold text-muted-foreground hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={processingRefund}
                className="rounded-full bg-emerald-700 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-800 transition disabled:opacity-50"
              >
                {processingRefund ? 'Processing...' : 'Mark Refund Sent & Notify Client'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Log External / Off-Platform Session (0% Bok Bok Fee) */}
      {showExternalModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              setSavingExternal(true)
              setFeedback(null)
              try {
                const res = await fetch('/api/dashboard/bookings', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    ...(expertId ? { expertId } : {}),
                    clientName: extClientName.trim(),
                    clientEmail: extClientEmail.trim(),
                    clientPhone: extClientPhone.trim(),
                    serviceId: extServiceId || undefined,
                    serviceTitle: extServiceTitle.trim() || undefined,
                    date: extDate,
                    time: extTime,
                    durationMinutes: Number(extDuration) || 45,
                    amount: Number(extAmount) || 0,
                    currency: extCurrency,
                    deliveryMode: extDeliveryMode,
                    externalSource: extSource,
                    externalSourceLabel: extCustomSource.trim() || undefined,
                    notes: extNotes.trim() || undefined,
                  }),
                })
                const json = await res.json()
                if (json.success) {
                  setShowExternalModal(false)
                  setExtClientName('')
                  setExtClientEmail('')
                  setExtClientPhone('')
                  setExtServiceId('')
                  setExtServiceTitle('')
                  setExtAmount('')
                  setExtCustomSource('')
                  setExtNotes('')
                  setStatusFilter('confirmed')
                  setFeedback({
                    type: 'success',
                    text: 'External session logged! 100% reflected in your analytics (0% platform fee).',
                  })
                  await loadBookings()
                } else {
                  setFeedback({
                    type: 'error',
                    text: json.error || 'Failed to log external session.',
                  })
                }
              } catch {
                setFeedback({
                  type: 'error',
                  text: 'Network error while logging external session.',
                })
              } finally {
                setSavingExternal(false)
              }
            }}
            className="w-full max-w-lg rounded-3xl bg-white p-6 text-[#14243b] shadow-2xl space-y-4 my-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#14243b]">
                  Log External Session
                </h3>
                <p className="text-[11px] text-[#637084]">
                  Record a session booked outside Bok Bok to track all your earnings in one place.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowExternalModal(false)}
                className="size-7 rounded-full bg-[#F1F5F9] text-xs font-bold text-[#637084] hover:bg-[#E2E8F0]"
              >
                ✕
              </button>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[11px] font-semibold text-emerald-900">
              0% Bok Bok commission — 100% of this session counts toward your personal analytics and net profit.
            </div>

            {/* Booking Source Selector */}
            <div>
              <label className="block text-xs font-bold text-[#14243b] mb-1.5">
                Where was this session booked from? *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {EXTERNAL_BOOKING_SOURCE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setExtSource(opt.id)}
                    className={`rounded-xl border px-2.5 py-2 text-[11px] font-bold transition text-center cursor-pointer ${
                      extSource === opt.id
                        ? 'border-[#14243b] bg-[#14243b] text-white'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#14243b] hover:border-[#14243b]'
                    }`}
                  >
                    {opt.labelEn}
                  </button>
                ))}
              </div>
              {(extSource === 'other' || extSource === 'other_platform') && (
                <input
                  type="text"
                  value={extCustomSource}
                  onChange={(e) => setExtCustomSource(e.target.value)}
                  placeholder="Specify platform or source name (e.g. Calendly, Upwork, Friend)..."
                  className="mt-2 w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#14243b] outline-none focus:border-[#14243b]"
                />
              )}
            </div>

            {/* Service Selection (Optional) */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-[#14243b] mb-1">
                  Link to Service (Optional)
                </label>
                <select
                  value={extServiceId}
                  onChange={(e) => {
                    const id = e.target.value
                    setExtServiceId(id)
                    const match = expertServices.find((s) => s._id === id)
                    if (match) {
                      setExtServiceTitle(match.title?.en || match.title?.ar || '')
                      if (match.durationMinutes) setExtDuration(String(match.durationMinutes))
                      if (typeof match.price === 'number') setExtAmount(String(match.price))
                      if (match.currency) setExtCurrency(match.currency)
                    }
                  }}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#14243b] outline-none focus:border-[#14243b]"
                >
                  <option value="">Custom session title...</option>
                  {expertServices.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.title?.en || s.title?.ar || 'Service'} ({s.price ?? 0} {s.currency || 'EGP'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#14243b] mb-1">
                  Session Title
                </label>
                <input
                  type="text"
                  value={extServiceTitle}
                  onChange={(e) => setExtServiceTitle(e.target.value)}
                  placeholder="e.g. 1-on-1 Strategy Call"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#14243b] outline-none focus:border-[#14243b]"
                />
              </div>
            </div>

            {/* Client Details */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-[#14243b] mb-1">
                  Client Name *
                </label>
                <input
                  type="text"
                  required
                  value={extClientName}
                  onChange={(e) => setExtClientName(e.target.value)}
                  placeholder="Full name"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#14243b] outline-none focus:border-[#14243b]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#14243b] mb-1">
                  Client Phone (Optional)
                </label>
                <input
                  type="tel"
                  value={extClientPhone}
                  onChange={(e) => setExtClientPhone(e.target.value)}
                  placeholder="01xxxxxxxxx"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#14243b] outline-none focus:border-[#14243b]"
                />
              </div>
            </div>

            {/* Date, Time & Duration */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-bold text-[#14243b] mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={extDate}
                  onChange={(e) => setExtDate(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#14243b] outline-none focus:border-[#14243b]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#14243b] mb-1">Time *</label>
                <input
                  type="time"
                  required
                  value={extTime}
                  onChange={(e) => setExtTime(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#14243b] outline-none focus:border-[#14243b]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#14243b] mb-1">Duration (min)</label>
                <input
                  type="number"
                  min={10}
                  max={480}
                  value={extDuration}
                  onChange={(e) => setExtDuration(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#14243b] outline-none focus:border-[#14243b]"
                />
              </div>
            </div>

            {/* Amount, Currency & Mode */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-bold text-[#14243b] mb-1">Amount Paid *</label>
                <input
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  value={extAmount}
                  onChange={(e) => setExtAmount(e.target.value)}
                  placeholder="e.g. 500"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#14243b] outline-none focus:border-[#14243b]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#14243b] mb-1">Currency</label>
                <select
                  value={extCurrency}
                  onChange={(e) => setExtCurrency(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#14243b] outline-none focus:border-[#14243b]"
                >
                  <option value="EGP">EGP</option>
                  <option value="USD">USD</option>
                  <option value="SAR">SAR</option>
                  <option value="AED">AED</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#14243b] mb-1">Format</label>
                <select
                  value={extDeliveryMode}
                  onChange={(e) => setExtDeliveryMode(e.target.value as 'ONLINE' | 'IN_PERSON')}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#14243b] outline-none focus:border-[#14243b]"
                >
                  <option value="ONLINE">Online</option>
                  <option value="IN_PERSON">In-Person</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#14243b] mb-1">Notes (Optional)</label>
              <input
                type="text"
                value={extNotes}
                onChange={(e) => setExtNotes(e.target.value)}
                placeholder="Optional note for your personal records..."
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#14243b] outline-none focus:border-[#14243b]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] pt-4">
              <button
                type="button"
                onClick={() => setShowExternalModal(false)}
                disabled={savingExternal}
                className="rounded-full px-4 py-2 text-xs font-bold text-[#637084] hover:bg-[#F1F5F9]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingExternal}
                className="rounded-full bg-[#14243b] px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition disabled:opacity-50 cursor-pointer"
              >
                {savingExternal ? 'Saving...' : 'Save External Session'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
