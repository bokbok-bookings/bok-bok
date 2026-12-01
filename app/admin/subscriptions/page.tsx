'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { Crown, RefreshCw, History, PlusCircle, XCircle, Loader2, X } from 'lucide-react'

interface AdminSubRow {
  expertId: string
  expertName: string
  expertSlug: string
  expertLocation: string
  expertEmail: string
  effectivePlan: 'hobby' | 'pro'
  hasProAccess: boolean
  status: string
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  daysRemaining: number
  paymentMethod: { maskedCard?: string; brand?: string } | null
}

interface AdminStats {
  totalExperts: number
  proActive: number
  hobby: number
  canceledPendingExpiry: number
  pastDue: number
  mrrEGP: number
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

export default function AdminSubscriptionsPage() {
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<AdminSubRow[]>([])
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [filter, setFilter] = useState<'all' | 'pro' | 'hobby' | 'past_due'>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [cronResult, setCronResult] = useState<string | null>(null)
  const [selectedExpertLogs, setSelectedExpertLogs] = useState<{
    expertName: string
    logs: LogEntry[]
    loading: boolean
  } | null>(null)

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

  const runAction = async (payload: Record<string, any>, busyKey: string) => {
    setBusyId(busyKey)
    try {
      const res = await fetch('/api/admin/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (payload.action === 'run_cron' && json.result) {
        setCronResult(JSON.stringify(json.result))
      }
      await load()
    } finally {
      setBusyId(null)
    }
  }

  const openLogs = async (row: AdminSubRow) => {
    setSelectedExpertLogs({ expertName: row.expertName, logs: [], loading: true })
    try {
      const res = await fetch(`/api/admin/subscriptions?expertId=${encodeURIComponent(row.expertId)}`)
      const json = await res.json()
      setSelectedExpertLogs({
        expertName: row.expertName,
        logs: json.logs || [],
        loading: false,
      })
    } catch {
      setSelectedExpertLogs({ expertName: row.expertName, logs: [], loading: false })
    }
  }

  const filtered = rows.filter((r) => {
    if (filter === 'pro') return r.hasProAccess
    if (filter === 'hobby') return !r.hasProAccess
    if (filter === 'past_due') return r.status === 'past_due'
    return true
  })

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-7 w-7 animate-spin text-[#2855C5]" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#101F49] flex items-center gap-2">
            <Crown className="h-6 w-6 text-amber-500" />
            Expert Subscriptions
          </h1>
          <p className="text-xs text-[#637084] mt-0.5">
            Single source of truth for Hobby vs Pro plans, renewals, and per-expert audit logs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => runAction({ action: 'run_cron' }, 'cron')}
          disabled={busyId === 'cron'}
          className="inline-flex items-center gap-2 rounded-xl bg-[#101F49] px-4 py-2 text-xs font-bold text-white hover:bg-[#1e3570] disabled:opacity-60 transition"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busyId === 'cron' ? 'animate-spin' : ''}`} />
          Run Renewal Cron Now
        </button>
      </div>

      {cronResult && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-mono text-emerald-900">
          Cron result: {cronResult}
        </div>
      )}

      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Active Pro', value: stats.proActive, tone: 'text-emerald-700' },
            { label: 'Hobby (Free)', value: stats.hobby, tone: 'text-slate-700' },
            { label: 'Canceled (Active)', value: stats.canceledPendingExpiry, tone: 'text-amber-700' },
            { label: 'Past Due', value: stats.pastDue, tone: 'text-red-700' },
            { label: 'Est. MRR', value: `EGP ${stats.mrrEGP.toLocaleString()}`, tone: 'text-[#101F49]' },
          ].map((card) => (
            <div key={card.label} className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
              <p className="text-[11px] font-semibold text-[#637084]">{card.label}</p>
              <p className={`text-xl font-extrabold mt-1 ${card.tone}`}>{card.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filter pills */}
      <div className="flex flex-wrap gap-2">
        {(['all', 'pro', 'hobby', 'past_due'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              filter === f
                ? 'bg-[#101F49] text-white'
                : 'bg-white border border-[#E2E8F0] text-[#637084] hover:border-[#101F49]'
            }`}
          >
            {f === 'all' ? 'All Experts' : f === 'pro' ? 'Pro' : f === 'hobby' ? 'Hobby' : 'Past Due'}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-[#637084]">
              <th className="p-3.5 font-semibold">Expert</th>
              <th className="p-3.5 font-semibold">Plan</th>
              <th className="p-3.5 font-semibold">Status</th>
              <th className="p-3.5 font-semibold">Period End</th>
              <th className="p-3.5 font-semibold">Card</th>
              <th className="p-3.5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {filtered.map((row) => (
              <tr key={row.expertId} className="hover:bg-[#F8FAFC]/60">
                <td className="p-3.5">
                  <p className="font-bold text-[#101F49]">{row.expertName}</p>
                  <p className="text-[11px] text-[#637084]">{row.expertEmail || row.expertSlug}</p>
                </td>
                <td className="p-3.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      row.hasProAccess
                        ? 'bg-primary text-accent'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {row.hasProAccess ? 'Pro' : 'Hobby'}
                  </span>
                </td>
                <td className="p-3.5 capitalize text-[#637084]">
                  {row.status}
                  {row.cancelAtPeriodEnd ? ' (ends at period)' : ''}
                </td>
                <td className="p-3.5 text-[#101F49]">
                  {row.currentPeriodEnd
                    ? `${new Date(row.currentPeriodEnd).toLocaleDateString()} (${row.daysRemaining}d)`
                    : '—'}
                </td>
                <td className="p-3.5 text-[#637084]">
                  {row.paymentMethod?.maskedCard || '—'}
                </td>
                <td className="p-3.5 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openLogs(row)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-[11px] font-bold text-[#101F49] hover:bg-slate-50"
                    >
                      <History className="h-3 w-3" />
                      Logs
                    </button>
                    <button
                      type="button"
                      disabled={busyId === `grant-${row.expertId}`}
                      onClick={() =>
                        runAction(
                          { action: 'grant_pro', expertId: row.expertId, days: 30 },
                          `grant-${row.expertId}`,
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <PlusCircle className="h-3 w-3" />
                      +30d Pro
                    </button>
                    {row.hasProAccess && (
                      <button
                        type="button"
                        disabled={busyId === `exp-${row.expertId}`}
                        onClick={() =>
                          runAction(
                            { action: 'expire', expertId: row.expertId },
                            `exp-${row.expertId}`,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-bold text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <XCircle className="h-3 w-3" />
                        Expire
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Per-Expert Audit Logs Modal */}
      {selectedExpertLogs && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelectedExpertLogs(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[80vh] flex flex-col rounded-2xl bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
              <h3 className="text-sm font-extrabold text-[#101F49]">
                Subscription Audit Log — {selectedExpertLogs.expertName}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedExpertLogs(null)}
                className="rounded-lg p-1 text-[#637084] hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-5">
              {selectedExpertLogs.loading ? (
                <div className="py-10 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto text-[#2855C5]" />
                </div>
              ) : selectedExpertLogs.logs.length === 0 ? (
                <p className="text-xs text-[#637084] text-center py-8">
                  No subscription events recorded for this expert yet.
                </p>
              ) : (
                <ul className="divide-y divide-[#F1F5F9] text-xs">
                  {selectedExpertLogs.logs.map((log) => (
                    <li key={log._id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-[#101F49]">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px]">
                            {log.event}
                          </span>
                          <span className="text-[11px] font-normal text-[#637084]">
                            by {log.actor}
                          </span>
                        </span>
                        <span className="text-[11px] text-[#637084]">
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-[#101F49]/90">{log.message}</p>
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
