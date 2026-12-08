'use client'

import { useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import type { Database, InteractionType, UserRole } from '@/lib/supabase/database.types'
import {
  VALID_FOLLOW_UP_CHANNELS,
  VALID_FOLLOW_UP_TONES,
  type ArtistInsightsResult,
  type EngagementStatus,
  type FollowUpChannel,
  type FollowUpMessageResult,
  type FollowUpTone,
} from '@/lib/ai/crm-schemas'
import type { AiErrorCode } from '@/lib/ai/gemini-client'
import AiErrorBanner, { type AiUiErrorState } from './ai-error-banner'
import {
  createArtistInteractionAction,
  deleteArtistInteractionAction,
  updateArtistInteractionAction,
} from './actions'

type ArtistRow = Database['public']['Tables']['artists']['Row']
type BookingRow = Database['public']['Tables']['bookings']['Row']
type ProjectRow = Database['public']['Tables']['projects']['Row']
type InvoiceRow = Database['public']['Tables']['invoices']['Row']
type InteractionRow = Database['public']['Tables']['artist_interactions']['Row']

export interface ArtistBookingSummary extends Pick<
  BookingRow,
  'id' | 'artist_id' | 'start_time' | 'end_time' | 'status' | 'notes'
> {
  rooms?: { name: string } | null
}

export type ArtistProjectSummary = Pick<
  ProjectRow,
  'id' | 'artist_id' | 'title' | 'type' | 'progress' | 'tracks' | 'deadline' | 'status'
>

export type ArtistInvoiceSummary = Pick<
  InvoiceRow,
  'id' | 'artist_id' | 'amount' | 'status' | 'due_date' | 'created_at'
>

interface ArtistDetailWorkspaceProps {
  artist: ArtistRow
  studioName: string
  bookings: ArtistBookingSummary[]
  projects: ArtistProjectSummary[]
  invoices: ArtistInvoiceSummary[]
  interactions: InteractionRow[]
  interactionsAvailable: boolean
  canViewInvoices: boolean
  isStaff: boolean
  isOwnerOrAdmin: boolean
  currentUserId?: string
  userRole?: UserRole
  initialTab?: 'insights' | 'follow-up' | 'timeline' | 'history'
  onClose: () => void
  onEditArtist: (artist: ArtistRow) => void
  onDeleteArtist: (id: string, name: string) => void
  onUnlinkPortal: (id: string, name: string) => void
  onInteractionsChange: (nextInteractions: InteractionRow[]) => void
}

const INTERACTION_TYPE_META: Record<
  InteractionType,
  { label: string; badgeClass: string }
> = {
  call: {
    label: 'Call',
    badgeClass: 'bg-accent-600/15 text-accent-400 border-accent-600/30',
  },
  meeting: {
    label: 'Meeting',
    badgeClass: 'bg-magenta/15 text-rose border-magenta/30',
  },
  whatsapp: {
    label: 'WhatsApp',
    badgeClass: 'bg-accent-500/15 text-accent-300 border-accent-500/30',
  },
  email: {
    label: 'Email',
    badgeClass: 'bg-accent-800/20 text-text-warm border-accent-800/30',
  },
  note: {
    label: 'Note',
    badgeClass: 'bg-bg-elevated text-text-secondary border-border-default',
  },
}

const ENGAGEMENT_BADGE_STYLES: Record<EngagementStatus, string> = {
  Active: 'bg-accent-600/20 text-accent-300 border-accent-600/40',
  Warm: 'bg-accent-500/15 text-accent-400 border-accent-500/30',
  'At Risk': 'bg-status-error/15 text-status-error border-status-error/30',
  'New Inquiry': 'bg-magenta/15 text-rose border-magenta/30',
  Inactive: 'bg-bg-elevated text-text-muted border-border-default',
  'Insufficient Data': 'bg-bg-elevated text-text-warm border-border-strong/40',
}

const PURPOSE_PRESETS = [
  'Studio Introduction',
  'Booking Check-in',
  'Project Status Update',
  'Re-engagement',
  'Invoice Follow-up',
  'Additional Studio Services',
  'Session Preparation',
]

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

export default function ArtistDetailWorkspace({
  artist,
  studioName,
  bookings,
  projects,
  invoices,
  interactions,
  interactionsAvailable,
  canViewInvoices,
  isStaff,
  isOwnerOrAdmin,
  currentUserId,
  initialTab = 'insights',
  onClose,
  onEditArtist,
  onDeleteArtist,
  onUnlinkPortal,
  onInteractionsChange,
}: ArtistDetailWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<'insights' | 'follow-up' | 'timeline' | 'history'>(
    initialTab
  )

  // AI Insights state
  const [insights, setInsights] = useState<ArtistInsightsResult | null>(null)
  const [insightsLoading, setInsightsLoading] = useState(false)
  const [insightsError, setInsightsError] = useState<AiUiErrorState | null>(null)
  const insightsInFlightRef = useRef(false)

  // AI Follow-up Generator state
  const [purpose, setPurpose] = useState<string>(() => {
    if (bookings.length === 0 && projects.length === 0) return 'Studio Introduction'
    if (projects.some((p) => p.status !== 'delivered')) return 'Project Status Update'
    if (canViewInvoices && invoices.some((i) => i.status === 'unpaid')) return 'Invoice Follow-up'
    if (bookings.length > 0) return 'Booking Check-in'
    return 'Re-engagement'
  })
  const [followUpContext, setFollowUpContext] = useState<string>('')
  const [tone, setTone] = useState<FollowUpTone>('Professional')
  const [channel, setChannel] = useState<FollowUpChannel>('WhatsApp')
  const [followUpResult, setFollowUpResult] = useState<FollowUpMessageResult | null>(null)
  const [editableSubject, setEditableSubject] = useState<string>('')
  const [editableMessage, setEditableMessage] = useState<string>('')
  const [followUpLoading, setFollowUpLoading] = useState(false)
  const [followUpError, setFollowUpError] = useState<AiUiErrorState | null>(null)
  const followUpInFlightRef = useRef(false)
  const [copiedState, setCopiedState] = useState<'idle' | 'copied'>('idle')

  // Interaction Timeline state
  const [interactionType, setInteractionType] = useState<InteractionType>('call')
  const [interactionNotes, setInteractionNotes] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')
  const [interactionError, setInteractionError] = useState<string | null>(null)
  const [pendingDeleteInteractionId, setPendingDeleteInteractionId] = useState<string | null>(null)
  const [interactionSuccess, setInteractionSuccess] = useState<string | null>(null)
  const [editingInteractionId, setEditingInteractionId] = useState<string | null>(null)
  const [editType, setEditType] = useState<InteractionType>('note')
  const [editNotes, setEditNotes] = useState('')
  const [editFollowUpDate, setEditFollowUpDate] = useState('')
  const [isMutating, startTransition] = useTransition()
  const [renderNowMs] = useState(() => Date.now())

  const upcomingBookingsCount = bookings.filter(
    (b) => b.status !== 'cancelled' && new Date(b.start_time).getTime() >= renderNowMs
  ).length
  const activeProjectsCount = projects.filter((p) => p.status !== 'delivered').length
  const unpaidInvoices = invoices.filter((i) => i.status === 'unpaid')
  const unpaidTotalInr = unpaidInvoices.reduce((sum, i) => sum + Number(i.amount || 0), 0)

  const handleGenerateInsights = async () => {
    if (insightsInFlightRef.current) return
    insightsInFlightRef.current = true
    setInsightsLoading(true)
    setInsightsError(null)
    try {
      const res = await fetch(`/api/crm/artists/${encodeURIComponent(artist.id)}/insights`, {
        method: 'POST',
      })
      const json = (await res.json()) as {
        insights?: ArtistInsightsResult
        error?: string
        errorCode?: AiErrorCode | 'CRM_ERROR'
        retryable?: boolean
      }
      if (!res.ok || !json.insights) {
        setInsightsError({
          message: json.error || 'Unable to generate AI insights right now.',
          errorCode: json.errorCode,
          retryable: json.retryable,
        })
        return
      }
      setInsights(json.insights)
    } catch {
      setInsightsError({
        message: 'Network error while contacting AI insights service. Please try again.',
        retryable: true,
      })
    } finally {
      insightsInFlightRef.current = false
      setInsightsLoading(false)
    }
  }

  const handleGenerateFollowUp = async () => {
    if (followUpInFlightRef.current) return
    if (!purpose.trim()) {
      setFollowUpError({
        message: 'Please specify a communication purpose.',
        errorCode: 'MALFORMED_REQUEST',
        retryable: false,
      })
      return
    }
    followUpInFlightRef.current = true
    setFollowUpLoading(true)
    setFollowUpError(null)
    setCopiedState('idle')

    try {
      const res = await fetch(`/api/crm/artists/${encodeURIComponent(artist.id)}/follow-up`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: purpose.trim(),
          context: followUpContext.trim(),
          tone,
          channel,
        }),
      })
      const json = (await res.json()) as {
        draft?: FollowUpMessageResult
        error?: string
        errorCode?: AiErrorCode | 'CRM_ERROR'
        retryable?: boolean
      }
      if (!res.ok || !json.draft) {
        setFollowUpError({
          message: json.error || 'Unable to generate follow-up message.',
          errorCode: json.errorCode,
          retryable: json.retryable,
        })
        return
      }
      setFollowUpResult(json.draft)
      setEditableSubject(json.draft.subject ?? '')
      setEditableMessage(json.draft.message)
    } catch {
      setFollowUpError({
        message: 'Network error while generating follow-up message. Please try again.',
        retryable: true,
      })
    } finally {
      followUpInFlightRef.current = false
      setFollowUpLoading(false)
    }
  }

  const handleCopyMessage = async () => {
    if (!editableMessage.trim()) return
    const textToCopy =
      channel === 'Email' && editableSubject.trim()
        ? `Subject: ${editableSubject.trim()}\n\n${editableMessage}`
        : editableMessage
    try {
      await navigator.clipboard.writeText(textToCopy)
      setCopiedState('copied')
      setTimeout(() => setCopiedState('idle'), 2000)
    } catch {
      setFollowUpError({
        message: 'Clipboard copy was blocked by browser permissions. Please copy manually.',
        retryable: false,
      })
    }
  }

  const handleCreateInteraction = (e: React.FormEvent) => {
    e.preventDefault()
    setInteractionError(null)
    setInteractionSuccess(null)

    startTransition(async () => {
      const res = await createArtistInteractionAction({
        artistId: artist.id,
        interactionType,
        notes: interactionNotes,
        followUpDate: followUpDate || null,
      })
      if (res.error) {
        setInteractionError(res.error)
        return
      }
      if (res.interaction) {
        onInteractionsChange([res.interaction, ...interactions])
      }
      setInteractionNotes('')
      setFollowUpDate('')
      setInteractionSuccess('Interaction logged to artist timeline.')
      setTimeout(() => setInteractionSuccess(null), 3000)
    })
  }

  const startEditingInteraction = (item: InteractionRow) => {
    setEditingInteractionId(item.id)
    setEditType(item.interaction_type)
    setEditNotes(item.notes)
    setEditFollowUpDate(item.follow_up_date || '')
    setInteractionError(null)
  }

  const handleUpdateInteraction = (id: string) => {
    setInteractionError(null)
    startTransition(async () => {
      const res = await updateArtistInteractionAction({
        interactionId: id,
        interactionType: editType,
        notes: editNotes,
        followUpDate: editFollowUpDate || null,
      })
      if (res.error) {
        setInteractionError(res.error)
        return
      }
      if (res.interaction) {
        onInteractionsChange(
          interactions.map((item) => (item.id === id ? res.interaction! : item))
        )
      }
      setEditingInteractionId(null)
    })
  }

  const handleDeleteInteraction = (id: string) => {
    setPendingDeleteInteractionId(id)
  }

  const confirmDeleteInteraction = () => {
    if (!pendingDeleteInteractionId) return
    const targetId = pendingDeleteInteractionId
    setInteractionError(null)
    startTransition(async () => {
      const res = await deleteArtistInteractionAction(targetId)
      setPendingDeleteInteractionId(null)
      if (res.error) {
        setInteractionError(res.error)
        toast.error(res.error)
        return
      }
      onInteractionsChange(interactions.filter((item) => item.id !== targetId))
      toast.success('Interaction entry removed')
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs animate-fade-in">
      <div className="relative flex h-full w-full max-w-4xl flex-col border-l border-border-default bg-bg-primary shadow-2xl overflow-hidden">
        {/* Top Artist Header */}
        <div className="border-b border-border-subtle bg-bg-secondary px-6 py-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent-600/20 border border-accent-600/30 text-base font-bold text-accent-400">
                {artist.name
                  .split(' ')
                  .map((w) => w[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-text-primary">{artist.name}</h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      artist.status === 'active'
                        ? 'bg-accent-600/15 text-accent-300 border border-accent-600/30'
                        : artist.status === 'new'
                        ? 'bg-magenta/15 text-rose border border-magenta/30'
                        : 'bg-bg-elevated text-text-muted border border-border-default'
                    }`}
                  >
                    {artist.status || 'new'}
                  </span>
                  {artist.profile_id && (
                    <span className="rounded-full bg-accent-600/20 border border-accent-600/30 px-2 py-0.5 text-[10px] font-semibold text-accent-400 uppercase tracking-wider">
                      Portal Linked
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
                  <span>{artist.genre || 'General Genre'}</span>
                  {artist.email && <span>• {artist.email}</span>}
                  {artist.phone && <span>• {artist.phone}</span>}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isStaff && (
                <>
                  <button
                    onClick={() => onEditArtist(artist)}
                    className="rounded-lg border border-border-default bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-primary hover:border-accent-500/40 transition-colors cursor-pointer"
                  >
                    Edit Artist
                  </button>
                  {artist.profile_id && isOwnerOrAdmin && (
                    <button
                      onClick={() => onUnlinkPortal(artist.id, artist.name)}
                      className="rounded-lg border border-accent-700/30 bg-accent-700/10 px-3 py-1.5 text-xs font-medium text-accent-400 hover:bg-accent-700/20 transition-colors cursor-pointer"
                    >
                      Unlink Portal
                    </button>
                  )}
                  <button
                    onClick={() => {
                      onDeleteArtist(artist.id, artist.name)
                    }}
                    className="rounded-lg border border-status-error/30 bg-status-error/10 px-3 py-1.5 text-xs font-medium text-status-error hover:bg-status-error/20 transition-colors cursor-pointer"
                  >
                    Delete
                  </button>
                </>
              )}
              <button
                onClick={onClose}
                aria-label="Close artist workspace"
                className="ml-1 rounded-lg border border-border-default bg-bg-primary p-1.5 text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* Grounded CRM Summary Strip */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-border-subtle bg-bg-primary/70 px-3 py-2">
              <span className="text-[10px] uppercase tracking-wider text-text-tertiary">Bookings</span>
              <p className="mt-0.5 text-sm font-bold text-text-primary">
                {bookings.length}{' '}
                <span className="text-xs font-normal text-text-secondary">
                  ({upcomingBookingsCount} upcoming)
                </span>
              </p>
            </div>
            <div className="rounded-lg border border-border-subtle bg-bg-primary/70 px-3 py-2">
              <span className="text-[10px] uppercase tracking-wider text-text-tertiary">Projects</span>
              <p className="mt-0.5 text-sm font-bold text-text-primary">
                {projects.length}{' '}
                <span className="text-xs font-normal text-text-secondary">
                  ({activeProjectsCount} active)
                </span>
              </p>
            </div>
            <div className="rounded-lg border border-border-subtle bg-bg-primary/70 px-3 py-2">
              <span className="text-[10px] uppercase tracking-wider text-text-tertiary">Billing</span>
              {canViewInvoices ? (
                <p className="mt-0.5 text-sm font-bold text-text-primary">
                  {unpaidInvoices.length > 0 ? (
                    <span className="text-status-error">
                      ₹{unpaidTotalInr.toLocaleString('en-IN')} unpaid
                    </span>
                  ) : (
                    <span className="text-accent-400">{invoices.length} settled</span>
                  )}
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-text-muted">Owner / Admin only</p>
              )}
            </div>
            <div className="rounded-lg border border-border-subtle bg-bg-primary/70 px-3 py-2">
              <span className="text-[10px] uppercase tracking-wider text-text-tertiary">
                Interactions
              </span>
              <p className="mt-0.5 text-sm font-bold text-text-primary">
                {interactions.length}{' '}
                <span className="text-xs font-normal text-text-secondary">logged</span>
              </p>
            </div>
          </div>

          {/* Workspace Sub-Navigation */}
          <div className="mt-4 flex flex-wrap gap-2">
            {(
              [
                { id: 'insights', label: 'AI Insights' },
                { id: 'follow-up', label: 'AI Follow-up Generator' },
                { id: 'timeline', label: `Interaction Timeline (${interactions.length})` },
                { id: 'history', label: 'CRM Records' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-accent-600/20 text-accent-400 border border-accent-600/40'
                    : 'text-text-secondary hover:bg-bg-elevated hover:text-text-primary border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Workspace Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* ── TAB 1: AI INSIGHTS ────────────────────────────────────────────── */}
          {activeTab === 'insights' && (
            <div className="space-y-5">
              <div className="glass-card rounded-xl border border-border-default p-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-text-primary">
                        AI Artist Intelligence
                      </h3>
                      <span className="rounded-full border border-magenta/30 bg-magenta/15 px-2 py-0.5 text-[10px] font-semibold text-rose">
                        Studio CRM AI
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-text-secondary">
                      Analyzes verified bookings, projects, invoices, and logged interactions for{' '}
                      <strong className="text-text-primary">{artist.name}</strong> in {studioName}.
                    </p>
                  </div>

                  <button
                    onClick={handleGenerateInsights}
                    disabled={insightsLoading}
                    className="shrink-0 rounded-lg bg-accent-600 px-4 py-2 text-xs font-semibold text-bg-primary transition-all hover:bg-accent-500 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {insightsLoading ? (
                      <>
                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-bg-primary border-t-transparent" />
                        Analyzing CRM Data...
                      </>
                    ) : insights ? (
                      'Regenerate Insights'
                    ) : (
                      'Generate Insights'
                    )}
                  </button>
                </div>

                {insights && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-[11px] text-text-tertiary">
                    <span>Generated at {formatTimestamp(insights.generatedAt)}</span>
                    <span className="text-text-warm">
                      AI summary grounded in database records — verify details before outreach
                    </span>
                  </div>
                )}
              </div>

              {insightsError && (
                <AiErrorBanner
                  titleFallback="Unable to generate AI insights"
                  error={insightsError}
                  isRetrying={insightsLoading}
                  onRetry={handleGenerateInsights}
                />
              )}

              {!insights && !insightsLoading && !insightsError && (
                <div className="glass-card rounded-xl border border-dashed border-border-default p-10 text-center">
                  <p className="text-sm font-semibold text-text-primary">
                    Ready to analyze {artist.name}
                  </p>
                  <p className="mx-auto mt-1.5 max-w-md text-xs text-text-secondary leading-relaxed">
                    Click <strong className="text-accent-400">Generate Insights</strong> to produce a
                    relationship summary, engagement status, business opportunities, next actions, and
                    retention checks using only verified CRM records.
                  </p>
                </div>
              )}

              {insights && (
                <div className="space-y-4 animate-fade-in">
                  {/* Relationship Summary & Engagement */}
                  <div className="glass-card rounded-xl border border-border-default p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-text-tertiary">
                        Relationship Summary
                      </h4>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          ENGAGEMENT_BADGE_STYLES[insights.engagementStatus]
                        }`}
                      >
                        Engagement: {insights.engagementStatus}
                      </span>
                    </div>
                    <p className="text-sm text-text-primary leading-relaxed">
                      {insights.relationshipSummary}
                    </p>
                    <div className="rounded-lg border border-border-subtle bg-bg-primary/60 p-3">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary block">
                        Current Engagement Assessment
                      </span>
                      <p className="mt-1 text-xs text-text-warm leading-relaxed">
                        {insights.engagementSummary}
                      </p>
                    </div>
                  </div>

                  {/* 4 Insight Quadrants */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <InsightListCard
                      title="Important Observations"
                      items={insights.importantObservations}
                      emptyText="No additional observations identified."
                      accentClass="text-accent-400"
                    />
                    <InsightListCard
                      title="Potential Business Opportunities"
                      items={insights.businessOpportunities}
                      emptyText="Insufficient booking/project history for upsell opportunities."
                      accentClass="text-accent-300"
                    />
                    <InsightListCard
                      title="Recommended Next Actions"
                      items={insights.recommendedNextActions}
                      emptyText="No immediate actions flagged."
                      accentClass="text-rose"
                    />
                    <InsightListCard
                      title="Potential Retention Concerns"
                      items={insights.retentionConcerns}
                      emptyText="No active retention concerns detected from current records."
                      accentClass="text-status-error"
                    />
                  </div>

                  {insights.insufficientDataNotes.length > 0 && (
                    <div className="rounded-xl border border-accent-700/30 bg-accent-700/10 p-4">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-accent-400">
                        Data Completeness & Insufficient Data Notes
                      </h4>
                      <ul className="mt-2 space-y-1 text-xs text-text-warm list-disc list-inside">
                        {insights.insufficientDataNotes.map((note, idx) => (
                          <li key={idx}>{note}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── TAB 2: AI FOLLOW-UP GENERATOR ─────────────────────────────────── */}
          {activeTab === 'follow-up' && (
            <div className="space-y-5">
              <div className="glass-card rounded-xl border border-border-default p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-text-primary">
                      AI Follow-up Message Generator
                    </h3>
                    <p className="mt-0.5 text-xs text-text-secondary">
                      Draft editable WhatsApp or Email outreach grounded in {artist.name}&apos;s CRM
                      data. Nothing is sent automatically.
                    </p>
                  </div>
                  <span className="rounded-full border border-accent-600/30 bg-accent-600/10 px-2.5 py-0.5 text-[10px] font-semibold text-accent-400">
                    Manual Review Required
                  </span>
                </div>

                {/* Preset Chips */}
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                    Quick Purpose Presets
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {PURPOSE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPurpose(preset)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer border ${
                          purpose === preset
                            ? 'bg-accent-600/20 text-accent-400 border-accent-600/40'
                            : 'bg-bg-elevated text-text-secondary border-border-default hover:text-text-primary'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-1">
                    <label
                      htmlFor="followup-purpose"
                      className="mb-1 block text-xs font-medium text-text-secondary"
                    >
                      Communication Purpose *
                    </label>
                    <input
                      id="followup-purpose"
                      type="text"
                      value={purpose}
                      onChange={(e) => setPurpose(e.target.value)}
                      placeholder="e.g. Booking Check-in"
                      className="w-full rounded-lg border border-border-default bg-bg-elevated px-3 py-2 text-sm text-text-primary focus:border-accent-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="followup-tone"
                      className="mb-1 block text-xs font-medium text-text-secondary"
                    >
                      Preferred Tone
                    </label>
                    <select
                      id="followup-tone"
                      value={tone}
                      onChange={(e) => setTone(e.target.value as FollowUpTone)}
                      className="w-full rounded-lg border border-border-default bg-bg-elevated px-3 py-2 text-sm text-text-primary focus:border-accent-500 focus:outline-none"
                    >
                      {VALID_FOLLOW_UP_TONES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="followup-channel"
                      className="mb-1 block text-xs font-medium text-text-secondary"
                    >
                      Channel
                    </label>
                    <select
                      id="followup-channel"
                      value={channel}
                      onChange={(e) => setChannel(e.target.value as FollowUpChannel)}
                      className="w-full rounded-lg border border-border-default bg-bg-elevated px-3 py-2 text-sm text-text-primary focus:border-accent-500 focus:outline-none"
                    >
                      {VALID_FOLLOW_UP_CHANNELS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="followup-context"
                    className="mb-1 block text-xs font-medium text-text-secondary"
                  >
                    Context / Reason for Contacting (Optional)
                  </label>
                  <textarea
                    id="followup-context"
                    rows={2}
                    value={followUpContext}
                    onChange={(e) => setFollowUpContext(e.target.value)}
                    placeholder="e.g. Checking whether they want to book Studio A for vocal overdubs next week."
                    className="w-full rounded-lg border border-border-default bg-bg-elevated px-3 py-2 text-sm text-text-primary placeholder-text-muted focus:border-accent-500 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-text-tertiary">
                    AI uses only verified CRM facts — never invents pricing, promises, or past talks.
                  </span>
                  <button
                    type="button"
                    onClick={handleGenerateFollowUp}
                    disabled={followUpLoading}
                    className="rounded-lg bg-accent-600 px-4 py-2 text-xs font-semibold text-bg-primary hover:bg-accent-500 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                  >
                    {followUpLoading ? (
                      <>
                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-bg-primary border-t-transparent" />
                        Drafting Message...
                      </>
                    ) : followUpResult ? (
                      'Regenerate Message'
                    ) : (
                      'Generate Message'
                    )}
                  </button>
                </div>
              </div>

              {followUpError && (
                <AiErrorBanner
                  titleFallback="Unable to generate follow-up draft"
                  error={followUpError}
                  isRetrying={followUpLoading}
                  onRetry={handleGenerateFollowUp}
                />
              )}

              {followUpResult && (
                <div className="glass-card rounded-xl border border-border-default p-5 space-y-4 animate-fade-in">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-text-primary">
                        Editable {followUpResult.channel} Draft
                      </span>
                      <span className="rounded-full bg-bg-elevated border border-border-default px-2 py-0.5 text-[10px] text-text-secondary">
                        {followUpResult.tone}
                      </span>
                    </div>
                    <span className="text-[11px] text-text-tertiary">
                      Generated {formatTimestamp(followUpResult.generatedAt)}
                    </span>
                  </div>

                  {followUpResult.channel === 'Email' && (
                    <div>
                      <label
                        htmlFor="draft-subject"
                        className="mb-1 block text-xs font-medium text-text-secondary"
                      >
                        Email Subject
                      </label>
                      <input
                        id="draft-subject"
                        type="text"
                        value={editableSubject}
                        onChange={(e) => setEditableSubject(e.target.value)}
                        className="w-full rounded-lg border border-border-default bg-bg-elevated px-3 py-2 text-sm text-text-primary focus:border-accent-500 focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="draft-body"
                      className="mb-1 block text-xs font-medium text-text-secondary"
                    >
                      Message Body (Editable)
                    </label>
                    <textarea
                      id="draft-body"
                      rows={8}
                      value={editableMessage}
                      onChange={(e) => setEditableMessage(e.target.value)}
                      className="w-full rounded-lg border border-border-default bg-bg-elevated px-3 py-2.5 text-sm text-text-primary leading-relaxed focus:border-accent-500 focus:outline-none"
                    />
                  </div>

                  {followUpResult.groundedNotes.length > 0 && (
                    <div className="rounded-lg border border-border-subtle bg-bg-primary/60 p-3">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary block">
                        CRM Facts Referenced
                      </span>
                      <ul className="mt-1 space-y-0.5 text-xs text-text-secondary list-disc list-inside">
                        {followUpResult.groundedNotes.map((note, idx) => (
                          <li key={idx}>{note}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleGenerateFollowUp}
                      disabled={followUpLoading}
                      className="rounded-lg border border-border-default bg-bg-elevated px-3.5 py-2 text-xs font-medium text-text-primary hover:border-accent-500/40 disabled:opacity-50 cursor-pointer"
                    >
                      Regenerate
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyMessage}
                      className="rounded-lg bg-accent-600 px-4 py-2 text-xs font-semibold text-bg-primary hover:bg-accent-500 cursor-pointer"
                    >
                      {copiedState === 'copied' ? 'Copied to Clipboard ✓' : 'Copy to Clipboard'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── TAB 3: INTERACTION TIMELINE ───────────────────────────────────── */}
          {activeTab === 'timeline' && (
            <div className="space-y-5">
              {!interactionsAvailable && (
                <div className="rounded-xl border border-accent-700/40 bg-accent-700/10 p-4 text-xs text-accent-400">
                  <strong>Database Migration Pending:</strong> The{' '}
                  <code>artist_interactions</code> table has not been applied to your Supabase
                  database yet. Apply{' '}
                  <code>supabase/migrations/20261208120000_create_artist_interactions.sql</code> to
                  enable saving interaction history.
                </div>
              )}

              {isStaff && (
                <form
                  onSubmit={handleCreateInteraction}
                  className="glass-card rounded-xl border border-border-default p-5 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-text-primary">Log New Interaction</h3>
                    <span className="text-[11px] text-text-tertiary">
                      Feeds directly into AI Insights
                    </span>
                  </div>

                  {interactionError && (
                    <div className="rounded-lg border border-status-error/30 bg-status-error/10 p-3 text-xs text-status-error">
                      {interactionError}
                    </div>
                  )}

                  {interactionSuccess && (
                    <div className="rounded-lg border border-accent-600/30 bg-accent-600/10 p-3 text-xs text-accent-300">
                      {interactionSuccess}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="interaction-type"
                        className="mb-1 block text-xs font-medium text-text-secondary"
                      >
                        Interaction Type
                      </label>
                      <select
                        id="interaction-type"
                        value={interactionType}
                        onChange={(e) => setInteractionType(e.target.value as InteractionType)}
                        className="w-full rounded-lg border border-border-default bg-bg-elevated px-3 py-2 text-sm text-text-primary focus:border-accent-500 focus:outline-none"
                      >
                        <option value="call">Phone Call</option>
                        <option value="meeting">Studio Meeting</option>
                        <option value="whatsapp">WhatsApp Message</option>
                        <option value="email">Email</option>
                        <option value="note">General Note</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="interaction-followup-date"
                        className="mb-1 block text-xs font-medium text-text-secondary"
                      >
                        Follow-up Date (Optional)
                      </label>
                      <input
                        id="interaction-followup-date"
                        type="date"
                        value={followUpDate}
                        onChange={(e) => setFollowUpDate(e.target.value)}
                        className="w-full rounded-lg border border-border-default bg-bg-elevated px-3 py-2 text-sm text-text-primary focus:border-accent-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="interaction-notes"
                      className="mb-1 block text-xs font-medium text-text-secondary"
                    >
                      Interaction Summary / Notes *
                    </label>
                    <textarea
                      id="interaction-notes"
                      rows={3}
                      required
                      value={interactionNotes}
                      onChange={(e) => setInteractionNotes(e.target.value)}
                      placeholder="Record discussion summary, requirements, or next steps..."
                      className="w-full rounded-lg border border-border-default bg-bg-elevated px-3 py-2 text-sm text-text-primary placeholder-text-muted focus:border-accent-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isMutating || !interactionsAvailable}
                      className="rounded-lg bg-accent-600 px-4 py-2 text-xs font-semibold text-bg-primary hover:bg-accent-500 disabled:opacity-50 cursor-pointer"
                    >
                      {isMutating ? 'Saving...' : '+ Add to Timeline'}
                    </button>
                  </div>
                </form>
              )}

              {/* Timeline List */}
              {interactions.length === 0 ? (
                <div className="glass-card rounded-xl border border-dashed border-border-default p-10 text-center">
                  <p className="text-sm font-semibold text-text-primary">No interactions logged yet</p>
                  <p className="mt-1 text-xs text-text-secondary">
                    Log calls, studio meetings, WhatsApp updates, or follow-up reminders above.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {interactions.map((item) => {
                    const meta = INTERACTION_TYPE_META[item.interaction_type]
                    const canDelete =
                      isOwnerOrAdmin || (Boolean(currentUserId) && item.created_by === currentUserId)
                    const isEditing = editingInteractionId === item.id

                    return (
                      <div
                        key={item.id}
                        className="glass-card rounded-xl border border-border-subtle p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            {item.follow_up_date && (
                              <span className="rounded-full border border-accent-600/30 bg-accent-600/10 px-2.5 py-0.5 text-[10px] font-semibold text-accent-400">
                                Follow-up: {item.follow_up_date}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-text-tertiary">
                            {formatTimestamp(item.created_at)}
                          </span>
                        </div>

                        {isEditing ? (
                          <div className="space-y-3 pt-1">
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <select
                                value={editType}
                                onChange={(e) => setEditType(e.target.value as InteractionType)}
                                className="rounded-lg border border-border-default bg-bg-elevated px-2.5 py-1.5 text-xs text-text-primary"
                              >
                                <option value="call">Phone Call</option>
                                <option value="meeting">Studio Meeting</option>
                                <option value="whatsapp">WhatsApp</option>
                                <option value="email">Email</option>
                                <option value="note">Note</option>
                              </select>
                              <input
                                type="date"
                                value={editFollowUpDate}
                                onChange={(e) => setEditFollowUpDate(e.target.value)}
                                className="rounded-lg border border-border-default bg-bg-elevated px-2.5 py-1.5 text-xs text-text-primary"
                              />
                            </div>
                            <textarea
                              rows={3}
                              value={editNotes}
                              onChange={(e) => setEditNotes(e.target.value)}
                              className="w-full rounded-lg border border-border-default bg-bg-elevated px-3 py-2 text-xs text-text-primary"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingInteractionId(null)}
                                className="rounded-lg border border-border-default px-3 py-1 text-xs text-text-secondary cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUpdateInteraction(item.id)}
                                disabled={isMutating}
                                className="rounded-lg bg-accent-600 px-3 py-1 text-xs font-semibold text-bg-primary cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="text-xs text-text-primary leading-relaxed whitespace-pre-wrap">
                              {item.notes}
                            </p>
                            {isStaff && (
                              <div className="flex justify-end gap-3 pt-1 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => startEditingInteraction(item)}
                                  className="text-text-secondary hover:text-text-primary cursor-pointer"
                                >
                                  Edit
                                </button>
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteInteraction(item.id)}
                                    className="text-status-error/80 hover:text-status-error cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── TAB 4: CRM RECORDS REFERENCE ──────────────────────────────────── */}
          {activeTab === 'history' && (
            <div className="space-y-5">
              {/* Bookings */}
              <div className="glass-card rounded-xl border border-border-subtle p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-text-tertiary mb-3">
                  Session Bookings ({bookings.length})
                </h4>
                {bookings.length === 0 ? (
                  <p className="text-xs text-text-secondary">No bookings recorded for this artist.</p>
                ) : (
                  <div className="space-y-2">
                    {bookings.map((b) => (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-primary/60 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-medium text-text-primary">
                            {formatTimestamp(b.start_time)}
                          </span>
                          {b.rooms?.name && (
                            <span className="ml-2 text-text-secondary">• {b.rooms.name}</span>
                          )}
                          {b.notes && (
                            <p className="mt-0.5 text-[11px] text-text-tertiary">{b.notes}</p>
                          )}
                        </div>
                        <span className="rounded-full border border-border-default bg-bg-elevated px-2 py-0.5 text-[10px] font-semibold uppercase text-accent-400">
                          {b.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Projects */}
              <div className="glass-card rounded-xl border border-border-subtle p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-text-tertiary mb-3">
                  Projects ({projects.length})
                </h4>
                {projects.length === 0 ? (
                  <p className="text-xs text-text-secondary">No projects recorded for this artist.</p>
                ) : (
                  <div className="space-y-2">
                    {projects.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-primary/60 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-medium text-text-primary">{p.title}</span>
                          {p.type && <span className="ml-2 text-text-secondary">({p.type})</span>}
                          <p className="mt-0.5 text-[11px] text-text-tertiary">
                            Progress: {p.progress ?? 0}% • Tracks: {p.tracks ?? 1}
                            {p.deadline ? ` • Deadline: ${p.deadline.slice(0, 10)}` : ''}
                          </p>
                        </div>
                        <span className="rounded-full border border-magenta/30 bg-magenta/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-rose">
                          {p.status || 'in-progress'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Invoices */}
              <div className="glass-card rounded-xl border border-border-subtle p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-text-tertiary mb-3">
                  Invoices
                </h4>
                {!canViewInvoices ? (
                  <p className="text-xs text-text-secondary">
                    Invoice details are restricted to Studio Owners and Admins.
                  </p>
                ) : invoices.length === 0 ? (
                  <p className="text-xs text-text-secondary">No invoices issued for this artist.</p>
                ) : (
                  <div className="space-y-2">
                    {invoices.map((inv) => (
                      <div
                        key={inv.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-primary/60 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-text-primary">
                            ₹{Number(inv.amount).toLocaleString('en-IN')}
                          </span>
                          {inv.due_date && (
                            <span className="ml-2 text-text-tertiary">
                              Due: {inv.due_date.slice(0, 10)}
                            </span>
                          )}
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            inv.status === 'unpaid'
                              ? 'border-status-error/30 bg-status-error/10 text-status-error'
                              : 'border-accent-600/30 bg-accent-600/10 text-accent-300'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={pendingDeleteInteractionId !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteInteractionId(null)
        }}
        title="Remove timeline interaction?"
        description="This deletes the logged interaction entry from the artist timeline."
        confirmLabel="Remove Entry"
        isPending={isMutating}
        onConfirm={confirmDeleteInteraction}
      />
    </div>
  )
}

function InsightListCard({
  title,
  items,
  emptyText,
  accentClass,
}: {
  title: string
  items: string[]
  emptyText: string
  accentClass: string
}) {
  return (
    <div className="glass-card rounded-xl border border-border-subtle p-4 space-y-2.5">
      <h4 className={`text-xs font-bold uppercase tracking-wider ${accentClass}`}>{title}</h4>
      {items.length === 0 ? (
        <p className="text-xs text-text-secondary italic">{emptyText}</p>
      ) : (
        <ul className="space-y-1.5 text-xs text-text-primary leading-relaxed">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-current ${accentClass}`} />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
