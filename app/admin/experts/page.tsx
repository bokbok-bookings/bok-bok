'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ExpertAdminItem } from '@/components/admin/expert-verification-card'
import { RefreshCw, Trash2, RotateCcw } from 'lucide-react'

type StatusTab = 'active' | 'suspended' | 'deleted'

export default function AdminExpertsPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [experts, setExperts] = useState<ExpertAdminItem[]>([])
  const [search, setSearch] = useState('')
  const [statusTab, setStatusTab] = useState<StatusTab>('active')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const loadExperts = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/experts')
      const json = await res.json()
      if (json.success) {
        setExperts(json.data || [])
      }
    } catch (err) {
      console.error('Failed to load experts:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadExperts()
  }, [loadExperts])

  const handleToggleFeatured = async (expertId: string) => {
    try {
      const res = await fetch('/api/admin/experts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expertId, action: 'toggle_featured' }),
      })
      const json = await res.json()
      if (json.success) {
        setExperts((prev) =>
          prev.map((e) => (e._id === expertId ? { ...e, featuredHome: !e.featuredHome } : e))
        )
      } else {
        alert(json.error || 'Failed to update featured status')
      }
    } catch (err: any) {
      alert(err.message || 'Error updating featured status')
    }
  }

  const handleExpertAction = async (
    expert: ExpertAdminItem,
    action: 'approve' | 'suspend' | 'soft_delete' | 'restore'
  ) => {
    const confirmMessage =
      action === 'soft_delete'
        ? `Soft-delete "${expert.name}"?\n\nTheir profile and all services will be archived and hidden from the marketplace, and their login disabled. All historical bookings, payments, reviews, and service records will be preserved safely.`
        : action === 'restore'
          ? `Restore "${expert.name}" from archive? They will be restored into "suspended" status so you can review before making them public again.`
          : action === 'suspend'
            ? `Suspend "${expert.name}"? Their profile and all services will immediately be hidden from the marketplace and cannot be booked.`
            : `Approve / unsuspend "${expert.name}" and make their profile and active services public again?`

    if (!confirm(confirmMessage)) return

    setBusyId(expert._id)
    setFeedback(null)
    try {
      const res = await fetch('/api/admin/experts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expertId: expert._id, action }),
      })
      const json = await res.json()
      if (json.success) {
        setFeedback({ type: 'success', text: json.message || 'Expert updated successfully.' })
        await loadExperts()
        router.refresh()
      } else {
        setFeedback({ type: 'error', text: json.error || 'Failed to update expert' })
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Error updating expert' })
    } finally {
      setBusyId(null)
    }
  }

  const isDeletedExpert = (e: ExpertAdminItem) => Boolean(e.isDeleted) || e.status === 'deleted'
  const activeCount = experts.filter((e) => !isDeletedExpert(e) && e.status !== 'suspended').length
  const suspendedCount = experts.filter((e) => !isDeletedExpert(e) && e.status === 'suspended').length
  const deletedCount = experts.filter((e) => isDeletedExpert(e)).length

  const filtered = experts.filter((exp) => {
    const deleted = isDeletedExpert(exp)
    if (statusTab === 'deleted' && !deleted) return false
    if (statusTab === 'suspended' && (deleted || exp.status !== 'suspended')) return false
    if (statusTab === 'active' && (deleted || exp.status === 'suspended')) return false

    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      exp.name?.toLowerCase().includes(q) ||
      exp.slug?.toLowerCase().includes(q) ||
      exp.originalSlug?.toLowerCase().includes(q) ||
      exp.role?.toLowerCase().includes(q) ||
      exp.categorySlug?.toLowerCase().includes(q)
    )
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E2E8F0] pb-5">
        <div>
          <span className="text-[10px] font-black uppercase tracking-wider text-primary">
            Expert Directory
          </span>
          <h1 className="mt-0.5 text-3xl font-semibold tracking-tight text-[#14243b]">
            Directory Experts ({activeCount + suspendedCount})
          </h1>
          <p className="text-xs text-[#637084] mt-0.5">
            Manage registered experts, suspend visibility, or soft-delete while preserving all historical bookings and service records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, slug, or role..."
            className="rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-xs text-[#14243b] outline-none focus:border-[#14243b] w-60"
          />
          <button
            type="button"
            onClick={() => loadExperts()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-bold text-[#14243b] hover:border-[#14243b] transition"
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {/* Status Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setStatusTab('active')}
          className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
            statusTab === 'active'
              ? 'bg-[#14243b] text-white'
              : 'bg-white border border-[#E2E8F0] text-[#637084] hover:text-[#14243b]'
          }`}
        >
          Active &amp; Pending ({activeCount})
        </button>
        <button
          type="button"
          onClick={() => setStatusTab('suspended')}
          className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
            statusTab === 'suspended'
              ? 'bg-amber-600 text-white'
              : 'bg-white border border-[#E2E8F0] text-[#637084] hover:text-amber-700'
          }`}
        >
          Suspended ({suspendedCount})
        </button>
        <button
          type="button"
          onClick={() => setStatusTab('deleted')}
          className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
            statusTab === 'deleted'
              ? 'bg-rose-700 text-white'
              : 'bg-white border border-[#E2E8F0] text-[#637084] hover:text-rose-700'
          }`}
        >
          Deleted / Archived ({deletedCount})
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading ? (
        <div className="py-20 grid place-items-center">
          <div className="flex flex-col items-center gap-3">
            <div className="size-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
            <p className="text-xs font-bold tracking-widest uppercase text-muted-foreground">
              Loading Directory Experts...
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border border-[#E2E8F0] bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-neutral-50/80 text-muted-foreground font-semibold">
                <th className="py-3.5 px-4 font-semibold">Expert</th>
                <th className="py-3.5 px-4 font-semibold">Headline</th>
                <th className="py-3.5 px-4 font-semibold">Category</th>
                <th className="py-3.5 px-4 font-semibold">Home Feature</th>
                <th className="py-3.5 px-4 font-semibold">Status</th>
                <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((exp) => (
                <tr key={exp._id} className="hover:bg-neutral-50/60 transition">
                  <td className="py-3.5 px-4">
                    <p className="font-bold text-foreground">{exp.name}</p>
                    <p className="text-[10px] text-muted-foreground font-mono">/{exp.slug}</p>
                  </td>
                  <td className="py-3.5 px-4 text-muted-foreground">{exp.role}</td>
                  <td className="py-3.5 px-4 text-muted-foreground">
                    {exp.categorySlug || 'marketing'}
                  </td>
                  <td className="py-3.5 px-4">
                    <button
                      type="button"
                      disabled={isDeletedExpert(exp) || exp.status === 'suspended'}
                      onClick={() => handleToggleFeatured(exp._id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                        isDeletedExpert(exp) || exp.status === 'suspended'
                          ? 'bg-neutral-100 text-muted-foreground/50 border border-border cursor-not-allowed'
                          : exp.featuredHome
                            ? 'bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs hover:bg-amber-200 cursor-pointer'
                            : 'bg-neutral-100 text-muted-foreground border border-border hover:bg-neutral-200 hover:text-foreground cursor-pointer'
                      }`}
                    >
                      <span>{exp.featuredHome ? 'Featured' : 'Not featured'}</span>
                    </button>
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        isDeletedExpert(exp)
                          ? 'bg-slate-100 text-slate-700 border border-slate-300'
                          : exp.status === 'approved' || !exp.status
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : exp.status === 'pending_review'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-rose-50 text-rose-800 border border-rose-200'
                      }`}
                    >
                      {isDeletedExpert(exp) ? 'deleted' : exp.status || 'approved'}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      {!isDeletedExpert(exp) && (
                        <Link
                          href={`/experts/${exp.slug}`}
                          target="_blank"
                          className="rounded-full border border-border bg-white px-3 py-1 text-[11px] font-bold text-foreground hover:bg-neutral-50 shadow-2xs transition"
                        >
                          Public Page ↗
                        </Link>
                      )}
                      <Link
                        href={`/dashboard?expertId=${exp._id}`}
                        target="_blank"
                        className="rounded-full border border-border bg-white px-3 py-1 text-[11px] font-bold text-foreground hover:bg-neutral-50 shadow-2xs transition"
                      >
                        Workspace ↗
                      </Link>
                      {isDeletedExpert(exp) ? (
                        <button
                          type="button"
                          disabled={busyId === exp._id}
                          onClick={() => handleExpertAction(exp, 'restore')}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 transition disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCcw size={12} /> Restore
                        </button>
                      ) : (
                        <>
                          {exp.status !== 'suspended' ? (
                            <button
                              type="button"
                              disabled={busyId === exp._id}
                              onClick={() => handleExpertAction(exp, 'suspend')}
                              className="rounded-full px-2.5 py-1 text-[11px] font-bold text-amber-700 hover:bg-amber-50 transition disabled:opacity-50 cursor-pointer"
                            >
                              Suspend
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === exp._id}
                              onClick={() => handleExpertAction(exp, 'approve')}
                              className="rounded-full px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50 transition disabled:opacity-50 cursor-pointer"
                            >
                              Unsuspend
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyId === exp._id}
                            onClick={() => handleExpertAction(exp, 'soft_delete')}
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50 transition disabled:opacity-50 cursor-pointer"
                            title="Soft-delete expert and archive services safely"
                          >
                            <Trash2 size={12} /> Delete
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

