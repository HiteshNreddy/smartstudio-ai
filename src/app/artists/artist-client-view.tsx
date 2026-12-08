'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import type { Database, UserRole } from '@/lib/supabase/database.types'
import {
  createArtistAction,
  updateArtistAction,
  deleteArtistAction,
  approveAccessRequestAction,
  rejectAccessRequestAction,
  unlinkArtistProfileAction,
  type ArtistActionState,
} from './actions'
import ArtistDetailWorkspace, {
  type ArtistBookingSummary,
  type ArtistInvoiceSummary,
  type ArtistProjectSummary,
} from './artist-detail-workspace'
import CrmRecommendationsPanel from './crm-recommendations-panel'

type ArtistRow = Database['public']['Tables']['artists']['Row']
type AccessRequestRow = Database['public']['Tables']['studio_access_requests']['Row']
type InteractionRow = Database['public']['Tables']['artist_interactions']['Row']

interface ArtistClientViewProps {
  artists: ArtistRow[]
  accessRequests?: AccessRequestRow[]
  bookings?: ArtistBookingSummary[]
  projects?: ArtistProjectSummary[]
  invoices?: ArtistInvoiceSummary[]
  interactions?: InteractionRow[]
  interactionsAvailable?: boolean
  canViewInvoices?: boolean
  studioName?: string
  currentUserId?: string
  isConfigured: boolean
  userRole?: UserRole
}

export default function ArtistClientView({
  artists,
  accessRequests = [],
  bookings = [],
  projects = [],
  invoices = [],
  interactions = [],
  interactionsAvailable = true,
  canViewInvoices = false,
  studioName = 'Muzico Studio',
  currentUserId,
  isConfigured,
  userRole,
}: ArtistClientViewProps) {
  const [activeTab, setActiveTab] = useState<'roster' | 'recommendations' | 'requests'>('roster')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'new' | 'inactive'>('all')
  const [selectedArtistId, setSelectedArtistId] = useState<string | null>(null)
  const [workspaceInitialTab, setWorkspaceInitialTab] = useState<
    'insights' | 'follow-up' | 'timeline'
  >('insights')
  const [localInteractions, setLocalInteractions] = useState<InteractionRow[]>(interactions)
  const [syncedInteractionsProp, setSyncedInteractionsProp] =
    useState<InteractionRow[]>(interactions)

  if (interactions !== syncedInteractionsProp) {
    setSyncedInteractionsProp(interactions)
    setLocalInteractions(interactions)
  }

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingArtist, setEditingArtist] = useState<ArtistRow | null>(null)
  const [formState, setFormState] = useState<ArtistActionState>({})
  const [confirmState, setConfirmState] = useState<{
    title: string
    description: string
    confirmLabel: string
    onConfirm: () => void
  } | null>(null)
  const [isPending, startTransition] = useTransition()

  const isStaff = userRole === 'owner' || userRole === 'admin' || userRole === 'engineer'
  const isOwnerOrAdmin = userRole === 'owner' || userRole === 'admin'
  const pendingRequests = accessRequests.filter((r) => r.status === 'pending')

  const selectedArtist = selectedArtistId
    ? artists.find((a) => a.id === selectedArtistId) ?? null
    : null

  const filteredArtists = artists.filter((artist) => {
    const matchesStatus =
      statusFilter === 'all' ? true : (artist.status || 'new') === statusFilter
    const q = searchQuery.trim().toLowerCase()
    if (!q) return matchesStatus
    return (
      matchesStatus &&
      (artist.name.toLowerCase().includes(q) ||
        (artist.genre && artist.genre.toLowerCase().includes(q)) ||
        (artist.email && artist.email.toLowerCase().includes(q)))
    )
  })

  const openArtistWorkspace = (
    artistId: string,
    tab: 'insights' | 'follow-up' | 'timeline' = 'insights'
  ) => {
    setWorkspaceInitialTab(tab)
    setSelectedArtistId(artistId)
  }

  const openCreateModal = () => {
    setEditingArtist(null)
    setFormState({})
    setIsModalOpen(true)
  }

  const openEditModal = (artist: ArtistRow) => {
    setEditingArtist(artist)
    setFormState({})
    setIsModalOpen(true)
  }

  const closeModal = () => {
    setIsModalOpen(false)
    setEditingArtist(null)
    setFormState({})
  }

  const handleSubmit = (formData: FormData) => {
    startTransition(async () => {
      let res: ArtistActionState
      if (editingArtist) {
        formData.append('id', editingArtist.id)
        res = await updateArtistAction({}, formData)
      } else {
        res = await createArtistAction({}, formData)
      }

      if (res.error) {
        setFormState(res)
      } else {
        closeModal()
      }
    })
  }

  const handleDelete = (id: string, name: string) => {
    setConfirmState({
      title: `Remove artist "${name}"?`,
      description:
        'This deletes the artist profile from your studio roster. Any linked history will no longer appear.',
      confirmLabel: 'Remove Artist',
      onConfirm: () => {
        startTransition(async () => {
          const res = await deleteArtistAction(id)
          setConfirmState(null)
          if (res.error) {
            toast.error(res.error)
          } else {
            toast.success(`Removed "${name}" from roster`)
            if (selectedArtistId === id) {
              setSelectedArtistId(null)
            }
          }
        })
      },
    })
  }

  const handleApproveRequest = (requestId: string, targetArtistId?: string) => {
    startTransition(async () => {
      const res = await approveAccessRequestAction(requestId, targetArtistId)
      if (res.error) {
        toast.error(res.error)
      } else {
        toast.success('Client access request approved')
      }
    })
  }

  const handleRejectRequest = (requestId: string) => {
    setConfirmState({
      title: 'Decline access request?',
      description: 'The artist will not be granted client portal access for this studio.',
      confirmLabel: 'Decline Request',
      onConfirm: () => {
        startTransition(async () => {
          const res = await rejectAccessRequestAction(requestId)
          setConfirmState(null)
          if (res.error) {
            toast.error(res.error)
          } else {
            toast.success('Access request declined')
          }
        })
      },
    })
  }

  const handleUnlinkProfile = (artistId: string, artistName: string) => {
    setConfirmState({
      title: `Unlink portal for "${artistName}"?`,
      description:
        'The client will immediately lose access to their SmartStudio AI portal for this artist profile.',
      confirmLabel: 'Unlink Portal',
      onConfirm: () => {
        startTransition(async () => {
          const res = await unlinkArtistProfileAction(artistId)
          setConfirmState(null)
          if (res.error) {
            toast.error(res.error)
          } else {
            toast.success(`Unlinked portal account for "${artistName}"`)
          }
        })
      },
    })
  }

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-text-primary">Artists & CRM</h1>
            <span className="rounded-full border border-magenta/30 bg-magenta/15 px-2.5 py-0.5 text-[10px] font-semibold text-rose">
              AI Client Intelligence
            </span>
          </div>
          <p className="mt-1 text-sm text-text-secondary">
            Manage recording artists, interaction timelines, AI client insights, and personalized follow-ups.
          </p>
        </div>
        {isStaff && isConfigured && (
          <button
            onClick={openCreateModal}
            className="rounded-lg bg-accent-600 px-4 py-2.5 text-sm font-semibold text-bg-primary transition-all hover:bg-accent-500 cursor-pointer"
          >
            + Add Artist
          </button>
        )}
      </div>

      {!isConfigured && (
        <div className="mb-6 rounded-xl border border-status-warning/30 bg-status-warning/10 p-4 text-xs text-status-warning flex items-center gap-3">
          <svg className="h-5 w-5 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <p>
            Database environment variables are placeholders in{' '}
            <code className="font-mono bg-bg-primary px-1 rounded">.env.local</code>. Database
            operations will be available once credentials are set.
          </p>
        </div>
      )}

      {/* Summary KPI Cards & Navigation Tabs */}
      <div className="mb-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-border-subtle pb-4">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setActiveTab('roster')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'roster'
                ? 'bg-accent-600/15 text-accent-400 border border-accent-600/30'
                : 'text-text-secondary hover:bg-bg-hover hover:text-text-primary'
            }`}
          >
            Artist Roster ({artists.length})
          </button>
          <button
            onClick={() => setActiveTab('recommendations')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'recommendations'
                ? 'bg-magenta/15 text-rose border border-magenta/30'
                : 'text-text-secondary hover:bg-bg-hover hover:text-text-primary'
            }`}
          >
            <span>AI Recommendations</span>
          </button>
          <button
            onClick={() => setActiveTab('requests')}
            className={`relative rounded-lg px-4 py-2 text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'requests'
                ? 'bg-accent-600/15 text-accent-400 border border-accent-600/30'
                : 'text-text-secondary hover:bg-bg-hover hover:text-text-primary'
            }`}
          >
            Access Requests
            {pendingRequests.length > 0 && (
              <span className="rounded-full bg-accent-600 px-1.5 py-0.2 text-[10px] font-bold text-bg-primary">
                {pendingRequests.length}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap gap-4 text-xs text-text-muted">
          <span>
            <strong className="text-accent-400">
              {artists.filter((a) => a.status === 'active').length}
            </strong>{' '}
            Active
          </span>
          <span>
            <strong className="text-rose">{pendingRequests.length}</strong> Pending Requests
          </span>
          <span>
            <strong className="text-text-primary">
              {artists.filter((a) => a.profile_id).length}
            </strong>{' '}
            Portal Accounts
          </span>
          <span>
            <strong className="text-text-warm">{localInteractions.length}</strong> Interactions
          </span>
        </div>
      </div>

      {/* ── AI CRM RECOMMENDATIONS TAB ─────────────────────────────────────────── */}
      {activeTab === 'recommendations' && (
        <CrmRecommendationsPanel
          studioName={studioName}
          artistsCount={artists.length}
          isConfigured={isConfigured}
          onOpenArtist={(artistId, tab) => openArtistWorkspace(artistId, tab || 'insights')}
        />
      )}

      {/* ── ACCESS REQUESTS TAB ────────────────────────────────────────────────── */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          {accessRequests.length === 0 ? (
            <div className="glass-card rounded-2xl border border-dashed border-border-default p-12 text-center">
              <h3 className="text-base font-semibold text-text-primary">No Access Requests</h3>
              <p className="mx-auto mt-1 max-w-sm text-xs text-text-muted">
                When new artists register publicly through the registration portal, their pending
                access requests will appear here for review and account linking.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {accessRequests.map((req) => (
                <div
                  key={req.id}
                  className="glass-card rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-border-subtle"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-text-primary">
                        {req.requested_artist_name}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          req.status === 'pending'
                            ? 'bg-status-warning/15 text-status-warning border border-status-warning/30'
                            : req.status === 'approved'
                            ? 'bg-status-success/15 text-status-success border border-status-success/30'
                            : 'bg-status-error/15 text-status-error border border-status-error/30'
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
                      {req.genre && (
                        <span>
                          Genre: <strong className="text-text-secondary">{req.genre}</strong>
                        </span>
                      )}
                      {req.phone && (
                        <span>
                          Phone: <strong className="text-text-secondary">{req.phone}</strong>
                        </span>
                      )}
                      <span>
                        Submitted:{' '}
                        {new Date(req.created_at).toLocaleDateString('en-IN', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    {req.notes && (
                      <p className="text-xs text-text-secondary italic mt-1 bg-bg-primary p-2 rounded border border-border-subtle">
                        &ldquo;{req.notes}&rdquo;
                      </p>
                    )}
                  </div>

                  {req.status === 'pending' && isOwnerOrAdmin && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleApproveRequest(req.id)}
                        disabled={isPending}
                        className="rounded-lg bg-accent-600 px-3.5 py-1.5 text-xs font-semibold text-bg-primary hover:bg-accent-500 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        Approve & Create Artist
                      </button>

                      {artists.filter((a) => !a.profile_id).length > 0 && (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) {
                              handleApproveRequest(req.id, e.target.value)
                            }
                          }}
                          disabled={isPending}
                          className="rounded-lg border border-border-default bg-bg-elevated px-2.5 py-1.5 text-xs text-text-secondary focus:border-accent-500 focus:outline-none"
                        >
                          <option value="" disabled>
                            Link to Existing Artist...
                          </option>
                          {artists
                            .filter((a) => !a.profile_id)
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name} ({a.genre || 'General'})
                              </option>
                            ))}
                        </select>
                      )}

                      <button
                        onClick={() => handleRejectRequest(req.id)}
                        disabled={isPending}
                        className="rounded-lg border border-status-error/30 bg-status-error/10 px-3 py-1.5 text-xs font-medium text-status-error hover:bg-status-error/20 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        Decline
                      </button>
                    </div>
                  )}

                  {req.status !== 'pending' && (
                    <span className="text-xs text-text-muted">
                      Resolved{' '}
                      {req.reviewed_at ? new Date(req.reviewed_at).toLocaleDateString('en-IN') : ''}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── ARTIST ROSTER TAB ──────────────────────────────────────────────────── */}
      {activeTab === 'roster' && (
        <>
          {artists.length > 0 && (
            <div className="mb-5 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-md">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search artists by name, genre, or email..."
                  className="w-full rounded-lg border border-border-default bg-bg-secondary px-3.5 py-2 text-xs text-text-primary placeholder-text-muted focus:border-accent-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['all', 'active', 'new', 'inactive'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold capitalize cursor-pointer transition-colors ${
                      statusFilter === status
                        ? 'border-accent-600/40 bg-accent-600/15 text-accent-400'
                        : 'border-border-default bg-bg-secondary text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>
          )}

          {artists.length === 0 ? (
            <div className="glass-card rounded-2xl border border-dashed border-border-default p-12 text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-600/10 text-accent-400">
                <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <line x1="19" y1="8" x2="19" y2="14" />
                  <line x1="16" y1="11" x2="22" y2="11" />
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-text-primary">No artists registered yet</h3>
              <p className="mx-auto mt-1 max-w-sm text-xs text-text-muted">
                Add recording artists or band contacts to unlock AI Insights, Follow-up Generation, and CRM tracking.
              </p>
              {isStaff && isConfigured && (
                <button
                  onClick={openCreateModal}
                  className="mt-5 rounded-lg bg-accent-600 px-4 py-2.5 text-xs font-semibold text-bg-primary transition-all hover:bg-accent-500 cursor-pointer"
                >
                  + Add First Artist
                </button>
              )}
            </div>
          ) : filteredArtists.length === 0 ? (
            <div className="glass-card rounded-xl border border-border-subtle p-8 text-center text-xs text-text-secondary">
              No artists match your current search or filter.
            </div>
          ) : (
            <div className="stagger-children grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredArtists.map((artist) => {
                const artistBookingsCount = bookings.filter((b) => b.artist_id === artist.id).length
                const artistProjectsCount = projects.filter((p) => p.artist_id === artist.id).length
                const artistInteractionsCount = localInteractions.filter(
                  (i) => i.artist_id === artist.id
                ).length
                const artistUnpaidCount = canViewInvoices
                  ? invoices.filter((inv) => inv.artist_id === artist.id && inv.status === 'unpaid')
                      .length
                  : 0

                return (
                  <div
                    key={artist.id}
                    className="glass-card glass-card-hover rounded-xl p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openArtistWorkspace(artist.id, 'insights')}
                          className="flex items-center gap-3 text-left group cursor-pointer"
                        >
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-600/15 text-sm font-bold text-accent-400">
                            {artist.name
                              .split(' ')
                              .map((w) => w[0])
                              .join('')
                              .slice(0, 2)
                              .toUpperCase()}
                          </div>
                          <div>
                            <p className="font-medium text-text-primary group-hover:text-accent-400 transition-colors">
                              {artist.name}
                            </p>
                            <p className="text-xs text-text-secondary">
                              {artist.genre || 'General'}
                            </p>
                          </div>
                        </button>
                        <div className="flex flex-col items-end gap-1">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                              artist.status === 'active'
                                ? 'bg-status-success/10 text-status-success'
                                : artist.status === 'new'
                                ? 'bg-accent-500/10 text-accent-400'
                                : 'bg-text-muted/10 text-text-muted'
                            }`}
                          >
                            {artist.status || 'new'}
                          </span>
                          {artist.profile_id ? (
                            <span className="rounded-full bg-accent-600/20 border border-accent-600/30 px-2 py-0.5 text-[9px] font-semibold text-accent-400 uppercase tracking-wider">
                              Portal Linked
                            </span>
                          ) : (
                            <span className="text-[10px] text-text-muted">Standard</span>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 space-y-1.5 text-xs text-text-muted">
                        {artist.email && (
                          <div className="flex items-center gap-2">
                            <svg className="h-3.5 w-3.5 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
                              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                              <path d="m22 6-10 7L2 6" />
                            </svg>
                            <span className="truncate">{artist.email}</span>
                          </div>
                        )}
                        {artist.phone && (
                          <div className="flex items-center gap-2">
                            <svg className="h-3.5 w-3.5 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
                              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                            </svg>
                            <span>{artist.phone}</span>
                          </div>
                        )}
                      </div>

                      {/* Compact CRM Activity Pills */}
                      <div className="mt-3 flex flex-wrap gap-1.5 text-[10px]">
                        <span className="rounded bg-bg-primary px-2 py-0.5 border border-border-subtle text-text-secondary">
                          {artistBookingsCount} Bookings
                        </span>
                        <span className="rounded bg-bg-primary px-2 py-0.5 border border-border-subtle text-text-secondary">
                          {artistProjectsCount} Projects
                        </span>
                        <span className="rounded bg-bg-primary px-2 py-0.5 border border-border-subtle text-text-secondary">
                          {artistInteractionsCount} Notes
                        </span>
                        {artistUnpaidCount > 0 && (
                          <span className="rounded bg-status-error/10 px-2 py-0.5 border border-status-error/30 text-status-error font-semibold">
                            {artistUnpaidCount} Unpaid
                          </span>
                        )}
                      </div>
                    </div>

                    {isStaff && isConfigured && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openArtistWorkspace(artist.id, 'insights')}
                            className="rounded-md bg-accent-600/15 border border-accent-600/30 px-2.5 py-1 text-[11px] font-semibold text-accent-400 hover:bg-accent-600/25 transition-colors cursor-pointer"
                          >
                            AI Insights
                          </button>
                          <button
                            type="button"
                            onClick={() => openArtistWorkspace(artist.id, 'follow-up')}
                            className="rounded-md bg-magenta/15 border border-magenta/30 px-2.5 py-1 text-[11px] font-semibold text-rose hover:bg-magenta/25 transition-colors cursor-pointer"
                          >
                            Follow-up
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {artist.profile_id && isOwnerOrAdmin && (
                            <button
                              onClick={() => handleUnlinkProfile(artist.id, artist.name)}
                              className="text-[11px] text-status-warning hover:text-status-warning/80 underline decoration-dotted px-1 transition-colors cursor-pointer"
                            >
                              Unlink
                            </button>
                          )}
                          <button
                            onClick={() => openEditModal(artist)}
                            className="text-xs text-text-secondary hover:text-text-primary px-1.5 py-1 rounded transition-colors cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDelete(artist.id, artist.name)}
                            className="text-xs text-status-error/80 hover:text-status-error px-1.5 py-1 rounded transition-colors cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}

      {/* Artist Detail & AI Workspace Drawer */}
      {selectedArtist && (
        <ArtistDetailWorkspace
          key={`${selectedArtist.id}-${workspaceInitialTab}`}
          artist={selectedArtist}
          studioName={studioName}
          bookings={bookings.filter((b) => b.artist_id === selectedArtist.id)}
          projects={projects.filter((p) => p.artist_id === selectedArtist.id)}
          invoices={
            canViewInvoices
              ? invoices.filter((i) => i.artist_id === selectedArtist.id)
              : []
          }
          interactions={localInteractions.filter((i) => i.artist_id === selectedArtist.id)}
          interactionsAvailable={interactionsAvailable}
          canViewInvoices={canViewInvoices}
          isStaff={isStaff}
          isOwnerOrAdmin={isOwnerOrAdmin}
          currentUserId={currentUserId}
          userRole={userRole}
          initialTab={workspaceInitialTab}
          onClose={() => setSelectedArtistId(null)}
          onEditArtist={openEditModal}
          onDeleteArtist={handleDelete}
          onUnlinkPortal={handleUnlinkProfile}
          onInteractionsChange={(updatedArtistInteractions) => {
            setLocalInteractions((prev) => [
              ...updatedArtistInteractions,
              ...prev.filter((item) => item.artist_id !== selectedArtist.id),
            ])
          }}
        />
      )}

      {/* Create / Edit Modal Dialog */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fade-in">
          <div className="glass-card w-full max-w-md rounded-2xl border border-border-default bg-bg-secondary p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold text-text-primary">
                {editingArtist ? 'Edit Artist Record' : 'Add New Artist'}
              </h2>
              <button onClick={closeModal} className="text-text-muted hover:text-text-primary cursor-pointer">
                ✕
              </button>
            </div>

            {formState.error && (
              <div className="mb-4 rounded-lg border border-status-error/30 bg-status-error/10 p-3 text-xs text-status-error">
                {formState.error}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault()
                const data = new FormData(e.currentTarget)
                handleSubmit(data)
              }}
              className="space-y-4"
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-text-secondary">
                  Artist / Band Name <span className="text-status-error">*</span>
                </label>
                <input
                  name="name"
                  type="text"
                  required
                  defaultValue={editingArtist?.name || ''}
                  placeholder="e.g. Arijit Vocal Ensemble"
                  className="w-full rounded-lg border border-border-default bg-bg-primary px-3 py-2 text-sm text-text-primary focus:border-accent-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-text-secondary">Primary Genre</label>
                <input
                  name="genre"
                  type="text"
                  defaultValue={editingArtist?.genre || ''}
                  placeholder="e.g. Indie Rock / Carnatic Fusion"
                  className="w-full rounded-lg border border-border-default bg-bg-primary px-3 py-2 text-sm text-text-primary focus:border-accent-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-secondary">Email</label>
                  <input
                    name="email"
                    type="email"
                    defaultValue={editingArtist?.email || ''}
                    placeholder="artist@example.com"
                    className="w-full rounded-lg border border-border-default bg-bg-primary px-3 py-2 text-sm text-text-primary focus:border-accent-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-secondary">Phone</label>
                  <input
                    name="phone"
                    type="tel"
                    defaultValue={editingArtist?.phone || ''}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-lg border border-border-default bg-bg-primary px-3 py-2 text-sm text-text-primary focus:border-accent-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-text-secondary">Status</label>
                <select
                  name="status"
                  defaultValue={editingArtist?.status || 'new'}
                  className="w-full rounded-lg border border-border-default bg-bg-primary px-3 py-2 text-sm text-text-primary focus:border-accent-600 focus:outline-none"
                >
                  <option value="new">New Inquiry</option>
                  <option value="active">Active Client</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

              <div className="mt-6 flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-lg border border-border-default px-4 py-2 text-xs font-medium text-text-secondary hover:bg-bg-hover cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-accent-600 px-4 py-2 text-xs font-semibold text-bg-primary hover:bg-accent-500 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                >
                  {isPending && (
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-bg-primary border-t-transparent" />
                  )}
                  {editingArtist ? 'Save Changes' : 'Create Artist'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmState !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null)
        }}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        isPending={isPending}
        onConfirm={() => confirmState?.onConfirm()}
      />
    </div>
  )
}
