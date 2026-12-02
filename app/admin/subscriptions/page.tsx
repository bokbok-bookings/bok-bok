'use client'

import React, { useState, useEffect, useCallback } from 'react'
import {
  Crown,
  RefreshCw,
  History,
  Settings2,
  Loader2,
  X,
  Search,
  CreditCard,
  Receipt,
  CheckCircle2,
  AlertCircle,
  Save,
  Calendar,
} from 'lucide-react'

interface AdminSubRow {
  expertId: string
  expertName: string
  expertSlug: string
  expertLocation: string
  expertEmail: string
  subscriptionId: string | null
  effectivePlan: 'hobby' | 'pro'
  plan: 'hobby' | 'pro'
  hasProAccess: boolean
  status: string
  priceEGP: number
  currentPeriodStart: string | null
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  daysRemaining: number
  failedAttempts: number
  hasCardToken: boolean
  hasAgreementId: boolean
  totalPaidEGP: number
  paidInvoicesCount: number
  paymentMethod: {
    maskedCard?: string
    brand?: string
    expiryMonth?: string
    expiryYear?: string
  } | null
}

interface AdminStats {
  totalExperts: number
  proActive: number
  hobby: number
  canceledPendingExpiry: number
  pastDue: number
  mrrEGP: number
}

interface ExpertDetail {
  expertId: string
  expertName: string
  expertSlug: string
  expertEmail: string
  expertLocation: string
  subscriptionId: string | null
  plan: 'hobby' | 'pro'
  effectivePlan: 'hobby' | 'pro'
  hasProAccess: boolean
  status: string
  priceEGP: number
  currentPeriodStart: string | null
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  canceledAt: string | null
  cancelReason: string | null
  graceEndsAt: string | null
  nextRetryAt: string | null
  failedAttempts: number
  daysRemaining: number
  hasCardToken: boolean
  hasAgreementId: boolean
  createdAt: string | null
  updatedAt: string | null
  paymentMethod: {
    maskedCard?: string
    brand?: string
    expiryMonth?: string
    expiryYear?: string
    savedAt?: string
  } | null
}

interface InvoiceEntry {
  _id: string
  reference: string
  kind: string
  amountEGP: number
  status: string
  attempt: number
  periodStart: string
  periodEnd: string
  kashierTransactionId: string | null
  failureReason: string | null
  paidAt: string | null
  createdAt: string
}

interface LogEntry {
  _id: string
  event: string
  actor: string
  fromStatus?: string
  toStatus?: string
  amountEGP?: number
  message: string
  createdAt: string
}

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function AdminSubscriptionsPage() {
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<AdminSubRow[]>([])
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [filter, setFilter] = useState<'all' | 'pro' | 'hobby' | 'canceled' | 'past_due'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [cronResult, setCronResult] = useState<string | null>(null)

  // Manage modal state
  const [modalOpen, setModalOpen] = useState(false)
  const [modalLoading, setModalLoading] = useState(false)
  const [modalTab, setModalTab] = useState<'edit' | 'invoices' | 'logs'>('edit')
  const [detail, setDetail] = useState<ExpertDetail | null>(null)
  const [invoices, setInvoices] = useState<InvoiceEntry[]>([])
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Editable form fields
  const [editPlan, setEditPlan] = useState<'pro' | 'hobby'>('pro')
  const [editStatus, setEditStatus] = useState<string>('active')
  const [editEndDate, setEditEndDate] = useState<string>('')
  const [editPriceEGP, setEditPriceEGP] = useState<string>('399')
  const [editCancelAtEnd, setEditCancelAtEnd] = useState<boolean>(false)
  const [editFailedAttempts, setEditFailedAttempts] = useState<string>('0')
  const [editNote, setEditNote] = useState<string>('')

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/subscriptions', { cache: 'no-store' })
      const json = await res.json()
      if (json.success) {
        setRows(json.data || [])
        setStats(json.stats || null)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const openManageModal = async (
    expertId: string,
    initialTab: 'edit' | 'invoices' | 'logs' = 'edit',
  ) => {
    setModalOpen(true)
    setModalTab(initialTab)
    setModalLoading(true)
    setSaveFeedback(null)
    setEditNote('')

    try {
      const res = await fetch(`/api/admin/subscriptions?expertId=${encodeURIComponent(expertId)}`, {
        cache: 'no-store',
      })
      const json = await res.json()
      if (json.success && json.detail) {
        const d: ExpertDetail = json.detail
        setDetail(d)
        setInvoices(json.invoices || [])
        setLogs(json.logs || [])
        setEditPlan(d.hasProAccess ? 'pro' : d.plan || 'pro')
        setEditStatus(d.status === 'none' ? 'active' : d.status)
        setEditEndDate(
          d.currentPeriodEnd
            ? toDatetimeLocalValue(d.currentPeriodEnd)
            : toDatetimeLocalValue(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()),
        )
        setEditPriceEGP(String(d.priceEGP ?? 399))
        setEditCancelAtEnd(Boolean(d.cancelAtPeriodEnd))
        setEditFailedAttempts(String(d.failedAttempts ?? 0))
      }
    } finally {
      setModalLoading(false)
    }
  }

  const applyEndDatePreset = (daysDelta: number | 'now') => {
    if (daysDelta === 'now') {
      setEditEndDate(toDatetimeLocalValue(new Date().toISOString()))
      return
    }
    const baseMs = editEndDate ? new Date(editEndDate).getTime() : Date.now()
    const startFrom = Number.isFinite(baseMs) && baseMs > Date.now() ? baseMs : Date.now()
    const next = new Date(startFrom + daysDelta * 24 * 60 * 60 * 1000)
    setEditEndDate(toDatetimeLocalValue(next.toISOString()))
    if (editStatus === 'expired' || editStatus === 'incomplete') {
      setEditStatus('active')
      setEditPlan('pro')
    }
  }

  const handleSaveChanges = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!detail) return
    setBusyId('save')
    setSaveFeedback(null)
    try {
      const res = await fetch('/api/admin/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_subscription',
          expertId: detail.expertId,
          plan: editPlan,
          status: editStatus,
          currentPeriodEnd: editEndDate ? new Date(editEndDate).toISOString() : undefined,
          priceEGP: Number(editPriceEGP),
          cancelAtPeriodEnd: editCancelAtEnd,
          failedAttempts: Number(editFailedAttempts),
          note: editNote,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to save changes')
      }
      setSaveFeedback({ type: 'ok', text: 'Subscription updated and logged.' })
      setEditNote('')
      await Promise.all([load(), openManageModal(detail.expertId, 'edit')])
    } catch (err: any) {
      setSaveFeedback({ type: 'err', text: err.message })
    } finally {
      setBusyId(null)
    }
  }

  const runCronNow = async () => {
    setBusyId('cron')
    try {
      const res = await fetch('/api/admin/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'run_cron' }),
      })
      const json = await res.json()
      if (json.result) {
        setCronResult(JSON.stringify(json.result))
      }
      await load()
    } finally {
      setBusyId(null)
    }
  }

  const filtered = rows.filter((r) => {
    if (filter === 'pro' && !r.hasProAccess) return false
    if (filter === 'hobby' && r.hasProAccess) return false
    if (filter === 'canceled' && !(r.status === 'canceled' && r.hasProAccess)) return false
    if (filter === 'past_due' && r.status !== 'past_due') return false

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase()
      const hay = `${r.expertName} ${r.expertEmail} ${r.expertSlug} ${r.expertLocation}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-primary flex items-center gap-2">
            <Crown className="h-6 w-6 text-accent" />
            Expert Subscriptions
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Inspect full subscription state, customize end dates & pricing, review invoices, and audit logs.
          </p>
        </div>

        <button
          type="button"
          onClick={runCronNow}
          disabled={busyId === 'cron'}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white hover:bg-primary/90 disabled:opacity-60 transition"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busyId === 'cron' ? 'animate-spin' : ''}`} />
          Run Renewal Cron Now
        </button>
      </div>

      {cronResult && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-mono text-emerald-900 flex items-center justify-between gap-2">
          <span className="break-all">Cron result: {cronResult}</span>
          <button type="button" onClick={() => setCronResult(null)} className="shrink-0 text-emerald-700 hover:text-emerald-950">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Active Pro', value: stats.proActive, tone: 'text-emerald-700' },
            { label: 'Hobby (Free)', value: stats.hobby, tone: 'text-slate-700' },
            { label: 'Canceled (Active)', value: stats.canceledPendingExpiry, tone: 'text-amber-700' },
            { label: 'Past Due', value: stats.pastDue, tone: 'text-red-700' },
            { label: 'Est. MRR', value: `EGP ${stats.mrrEGP.toLocaleString()}`, tone: 'text-primary' },
          ].map((card) => (
            <div key={card.label} className="rounded-2xl border border-border bg-white p-4">
              <p className="text-[11px] font-semibold text-muted-foreground">{card.label}</p>
              <p className={`text-xl font-extrabold mt-1 ${card.tone}`}>{card.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Search & Filter pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'all', label: 'All Experts' },
              { id: 'pro', label: 'Pro' },
              { id: 'hobby', label: 'Hobby' },
              { id: 'canceled', label: 'Canceled (Active)' },
              { id: 'past_due', label: 'Past Due' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                filter === f.id
                  ? 'bg-primary text-white'
                  : 'bg-white border border-border text-muted-foreground hover:border-primary'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search expert name or email..."
            className="w-full rounded-xl border border-border bg-white pl-8 pr-3 py-1.5 text-xs text-primary outline-none focus:border-primary"
          />
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-border bg-white overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border bg-secondary/60 text-left text-muted-foreground">
              <th className="p-3.5 font-semibold">Expert</th>
              <th className="p-3.5 font-semibold">Plan & Status</th>
              <th className="p-3.5 font-semibold">Price</th>
              <th className="p-3.5 font-semibold">Period End</th>
              <th className="p-3.5 font-semibold">Saved Card & MIT</th>
              <th className="p-3.5 font-semibold">Total Paid</th>
              <th className="p-3.5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {filtered.map((row) => (
              <tr key={row.expertId} className="hover:bg-secondary/30">
                <td className="p-3.5">
                  <p className="font-bold text-primary">{row.expertName}</p>
                  <p className="text-[11px] text-muted-foreground">{row.expertEmail || row.expertSlug}</p>
                </td>
                <td className="p-3.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        row.hasProAccess
                          ? 'bg-primary text-accent'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {row.hasProAccess ? 'Pro' : 'Hobby'}
                    </span>
                    <span className="capitalize text-[11px] text-muted-foreground">
                      {row.status}
                      {row.cancelAtPeriodEnd ? ' · no renew' : ''}
                    </span>
                  </div>
                </td>
                <td className="p-3.5 font-semibold text-primary">
                  {row.hasProAccess ? `EGP ${row.priceEGP}` : 'EGP 0'}
                </td>
                <td className="p-3.5 text-primary">
                  {row.currentPeriodEnd ? (
                    <div>
                      <p className="font-semibold">
                        {new Date(row.currentPeriodEnd).toLocaleDateString()}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {row.daysRemaining}d left
                      </p>
                    </div>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="p-3.5">
                  {row.paymentMethod?.maskedCard ? (
                    <div>
                      <p className="font-medium text-primary">
                        {row.paymentMethod.brand || 'Card'} · {row.paymentMethod.maskedCard}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {row.hasAgreementId ? '✓ Auto-renew ready' : '⚠ Missing agreementId'}
                      </p>
                    </div>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="p-3.5">
                  <p className="font-bold text-primary">EGP {row.totalPaidEGP.toLocaleString()}</p>
                  <p className="text-[10px] text-muted-foreground">{row.paidInvoicesCount} paid</p>
                </td>
                <td className="p-3.5 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openManageModal(row.expertId, 'edit')}
                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-bold text-white hover:bg-primary/90 transition"
                    >
                      <Settings2 className="h-3 w-3 text-accent" />
                      Manage
                    </button>
                    <button
                      type="button"
                      onClick={() => openManageModal(row.expertId, 'logs')}
                      className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-bold text-primary hover:bg-secondary transition"
                    >
                      <History className="h-3 w-3" />
                      Logs
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Full Subscription Manage & Details Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-border overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="bg-primary px-6 py-4 text-white flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold flex items-center gap-2">
                  <Crown className="h-4 w-4 text-accent" />
                  {detail ? detail.expertName : 'Loading...'}
                </h2>
                {detail && (
                  <p className="text-[11px] text-white/75 mt-0.5">
                    {detail.expertEmail} · Expert ID: <span className="font-mono">{detail.expertId}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-white/75 hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-border bg-secondary/50 px-6 gap-1">
              {(
                [
                  { id: 'edit', label: 'Edit & Details', icon: Settings2 },
                  { id: 'invoices', label: `Invoices (${invoices.length})`, icon: Receipt },
                  { id: 'logs', label: `Audit Logs (${logs.length})`, icon: History },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setModalTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-4 py-3 text-xs font-bold border-b-2 transition ${
                      modalTab === tab.id
                        ? 'border-primary text-primary bg-white'
                        : 'border-transparent text-muted-foreground hover:text-primary'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                )
              })}
            </div>

            {/* Modal Body */}
            <div className="overflow-y-auto p-6 space-y-5 flex-1">
              {modalLoading || !detail ? (
                <div className="py-16 text-center">
                  <Loader2 className="h-6 w-6 animate-spin mx-auto text-primary" />
                </div>
              ) : modalTab === 'edit' ? (
                <form onSubmit={handleSaveChanges} className="space-y-5">
                  {saveFeedback && (
                    <div
                      className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${
                        saveFeedback.type === 'ok'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-red-200 bg-red-50 text-red-700'
                      }`}
                    >
                      {saveFeedback.type === 'ok' ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0" />
                      )}
                      {saveFeedback.text}
                    </div>
                  )}

                  {/* Technical Snapshot */}
                  <div className="grid sm:grid-cols-3 gap-3 rounded-xl border border-border bg-secondary/40 p-4 text-xs">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Effective Access</p>
                      <p className="font-extrabold text-primary mt-0.5">
                        {detail.hasProAccess ? 'PRO (All Markets)' : 'HOBBY (Egypt Only)'}
                      </p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        {detail.daysRemaining} days left
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                        <CreditCard className="h-3 w-3" /> Saved Card
                      </p>
                      <p className="font-bold text-primary mt-0.5">
                        {detail.paymentMethod?.maskedCard
                          ? `${detail.paymentMethod.brand || 'Card'} · ${detail.paymentMethod.maskedCard}`
                          : 'None'}
                      </p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        {detail.paymentMethod?.expiryMonth && detail.paymentMethod?.expiryYear
                          ? `Exp ${detail.paymentMethod.expiryMonth}/${detail.paymentMethod.expiryYear} · `
                          : ''}
                        {detail.hasAgreementId ? 'Agreement OK' : 'No Agreement'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Subscription Meta</p>
                      <p className="font-mono text-[10px] text-primary mt-0.5 truncate">
                        {detail.subscriptionId || 'Not created yet'}
                      </p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        {detail.nextRetryAt
                          ? `Next retry: ${new Date(detail.nextRetryAt).toLocaleDateString()}`
                          : detail.graceEndsAt
                            ? `Grace ends: ${new Date(detail.graceEndsAt).toLocaleDateString()}`
                            : detail.updatedAt
                              ? `Updated: ${new Date(detail.updatedAt).toLocaleDateString()}`
                              : '—'}
                      </p>
                    </div>
                  </div>

                  {/* Plan & Status */}
                  <div className="grid sm:grid-cols-2 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-primary">Plan</span>
                      <select
                        value={editPlan}
                        onChange={(e) => setEditPlan(e.target.value as 'pro' | 'hobby')}
                        className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-primary outline-none focus:border-primary"
                      >
                        <option value="pro">Pro (Egypt + GCC + Global)</option>
                        <option value="hobby">Hobby (Egypt only)</option>
                      </select>
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-primary">Status</span>
                      <select
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value)}
                        className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-primary outline-none focus:border-primary"
                      >
                        <option value="active">active (auto-renews)</option>
                        <option value="canceled">canceled (access until end date)</option>
                        <option value="past_due">past_due (in grace window)</option>
                        <option value="expired">expired (reverted to Hobby)</option>
                        <option value="incomplete">incomplete (checkout pending)</option>
                      </select>
                    </label>
                  </div>

                  {/* Custom Ending Date + Quick Presets */}
                  <div className="space-y-2 rounded-xl border border-border p-4 bg-white">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-primary flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-accent" />
                        Period Ending Date & Time (extend or set any date)
                      </span>
                      <input
                        type="datetime-local"
                        value={editEndDate}
                        onChange={(e) => setEditEndDate(e.target.value)}
                        className="w-full rounded-xl border border-border px-3 py-2 text-xs font-semibold text-primary outline-none focus:border-primary"
                      />
                    </label>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {[
                        { label: '+7 days', delta: 7 as const },
                        { label: '+14 days', delta: 14 as const },
                        { label: '+30 days', delta: 30 as const },
                        { label: '+90 days', delta: 90 as const },
                        { label: '+1 year', delta: 365 as const },
                        { label: 'Set to Now', delta: 'now' as const },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => applyEndDatePreset(p.delta)}
                          className="rounded-lg border border-border bg-secondary/60 px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-secondary transition"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Price, Failed Attempts, Auto-Renew */}
                  <div className="grid sm:grid-cols-3 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-primary">Monthly Price (EGP)</span>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={editPriceEGP}
                        onChange={(e) => setEditPriceEGP(e.target.value)}
                        className="w-full rounded-xl border border-border px-3 py-2 text-xs font-semibold text-primary outline-none focus:border-primary"
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-primary">Failed Attempts</span>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={editFailedAttempts}
                        onChange={(e) => setEditFailedAttempts(e.target.value)}
                        className="w-full rounded-xl border border-border px-3 py-2 text-xs font-semibold text-primary outline-none focus:border-primary"
                      />
                    </label>

                    <label className="flex items-center gap-2.5 pt-5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={editCancelAtEnd}
                        onChange={(e) => setEditCancelAtEnd(e.target.checked)}
                        className="h-4 w-4 rounded accent-primary"
                      />
                      <span className="text-xs font-bold text-primary">Cancel at period end</span>
                    </label>
                  </div>

                  {/* Admin Note */}
                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-primary">Admin Audit Note (optional)</span>
                    <input
                      type="text"
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      placeholder="e.g. Extended 60 days as launch partner comp"
                      className="w-full rounded-xl border border-border px-3 py-2 text-xs text-primary outline-none focus:border-primary"
                    />
                  </label>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-muted-foreground hover:text-primary"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={busyId === 'save'}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-accent hover:bg-accent-hover px-5 py-2 text-xs font-extrabold text-primary disabled:opacity-60 transition"
                    >
                      {busyId === 'save' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Save Subscription Changes
                    </button>
                  </div>
                </form>
              ) : modalTab === 'invoices' ? (
                invoices.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-10">
                    No invoices recorded for this expert yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border text-left text-muted-foreground">
                          <th className="py-2 pr-3 font-semibold">Reference</th>
                          <th className="py-2 pr-3 font-semibold">Kind</th>
                          <th className="py-2 pr-3 font-semibold">Amount</th>
                          <th className="py-2 pr-3 font-semibold">Status</th>
                          <th className="py-2 pr-3 font-semibold">Kashier Tx</th>
                          <th className="py-2 font-semibold">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {invoices.map((inv) => (
                          <tr key={inv._id}>
                            <td className="py-2.5 pr-3 font-mono text-[11px] text-primary">
                              {inv.reference}
                              {inv.failureReason && (
                                <p className="font-sans text-[10px] text-red-600">{inv.failureReason}</p>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 capitalize text-muted-foreground">
                              {inv.kind.replace('_', ' ')} #{inv.attempt}
                            </td>
                            <td className="py-2.5 pr-3 font-bold text-primary">EGP {inv.amountEGP}</td>
                            <td className="py-2.5 pr-3">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  inv.status === 'paid'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : inv.status === 'failed'
                                      ? 'bg-red-100 text-red-700'
                                      : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {inv.status}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-[10px] text-muted-foreground">
                              {inv.kashierTransactionId || '—'}
                            </td>
                            <td className="py-2.5 text-muted-foreground">
                              {new Date(inv.paidAt || inv.createdAt).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : logs.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-10">
                  No subscription events recorded for this expert yet.
                </p>
              ) : (
                <ul className="divide-y divide-border/60 text-xs">
                  {logs.map((log) => (
                    <li key={log._id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-primary">
                          <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px]">
                            {log.event}
                          </span>
                          <span className="text-[11px] font-normal text-muted-foreground">
                            by {log.actor}
                            {log.fromStatus && log.toStatus ? ` (${log.fromStatus} → ${log.toStatus})` : ''}
                          </span>
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-primary/90">{log.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
