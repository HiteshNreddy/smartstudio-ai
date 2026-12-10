'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import {
  EnvelopeSimple,
  LinkBreak,
  MagnifyingGlass,
  PencilSimple,
  Phone,
  Plus,
  Sparkle,
  Trash,
  UsersThree,
  Warning,
} from '@phosphor-icons/react'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { EmptyState } from '@/components/shared/empty-state'
import { FadeIn, StaggerItem, StaggerList } from '@/components/shared/motion'
import { PageHeader } from '@/components/shared/page-header'
import { StatusBadge } from '@/components/shared/status-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { FieldLabel, FormSelect } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
      statusFilter === 'all' || (artist.status || 'new') === statusFilter
    const q = searchQuery.trim().toLowerCase()
    const matchesSearch =
      !q ||
      artist.name.toLowerCase().includes(q) ||
      (artist.genre || '').toLowerCase().includes(q) ||
      (artist.email || '').toLowerCase().includes(q)
    return matchesStatus && matchesSearch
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
      const res = editingArtist
        ? await updateArtistAction({}, formData)
        : await createArtistAction({}, formData)

      if (res.error) {
        setFormState(res)
        toast.error(res.error)
      } else {
        closeModal()
        toast.success(editingArtist ? 'Artist profile updated' : 'Artist added to CRM')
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
    <FadeIn className="space-y-6">
      <PageHeader
        title="Artists & CRM"
        badge={
          <Badge variant="magenta">
            <Sparkle weight="fill" className="size-3" />
            AI Intelligence
          </Badge>
        }
        description="Client roster, interaction timelines, grounded AI insights, and personalized follow-ups."
        actions={
          isStaff && isConfigured ? (
            <Button onClick={openCreateModal}>
              <Plus weight="bold" className="size-4" />
              Add Artist
            </Button>
          ) : undefined
        }
      />

      {!isConfigured && (
        <div className="flex items-center gap-3 rounded-xl border border-status-warning/35 bg-status-warning/10 p-4 text-xs text-status-warning">
          <Warning weight="duotone" className="size-5 shrink-0" />
          <p>
            Database environment variables are placeholders in{' '}
            <code className="rounded bg-bg-surface px-1 font-mono">.env.local</code>.
          </p>
        </div>
      )}

      {/* Navigation Tabs & Live Metrics Strip */}
      <Tabs
        value={activeTab}
        onValueChange={(v) =>
          setActiveTab(v as 'roster' | 'recommendations' | 'requests')
        }
        className="space-y-5"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-border-subtle pb-4">
          <TabsList className="w-full sm:w-auto overflow-x-auto">
            <TabsTrigger value="roster">
              Artist Roster ({artists.length})
            </TabsTrigger>
            <TabsTrigger value="recommendations" className="gap-1.5">
              <Sparkle weight="fill" className="size-3.5 text-rose" />
              AI Recommendations
            </TabsTrigger>
            <TabsTrigger value="requests" className="gap-1.5">
              <span>Access Requests</span>
              {pendingRequests.length > 0 && (
                <Badge variant="gold" className="px-1.5 py-0 text-[9px]">
                  {pendingRequests.length}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-text-muted tabular-nums">
            <span>
              <strong className="text-accent-400">
                {artists.filter((a) => a.status === 'active').length}
              </strong>{' '}
              Active
            </span>
            <span>
              <strong className="text-rose">{pendingRequests.length}</strong> Pending
            </span>
            <span>
              <strong className="text-text-primary">
                {artists.filter((a) => a.profile_id).length}
              </strong>{' '}
              Portal Linked
            </span>
            <span>
              <strong className="text-text-warm">{localInteractions.length}</strong> Notes
            </span>
          </div>
        </div>

        {/* ── TAB 1: ARTIST ROSTER ───────────────────────────────────────────── */}
        <TabsContent value="roster" className="space-y-5">
          {artists.length > 0 && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-md">
                <MagnifyingGlass
                  weight="bold"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-text-muted"
                />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search artists by name, genre, or email..."
                  className="pl-8 text-xs"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['all', 'active', 'new', 'inactive'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize cursor-pointer transition-colors ${
                      statusFilter === status
                        ? 'border-accent-600/40 bg-accent-600/15 text-accent-400'
                        : 'border-border-default bg-bg-surface text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>
          )}

          {artists.length === 0 ? (
            <EmptyState
              icon={<UsersThree weight="duotone" className="size-6" />}
              title="No artists registered yet"
              description="Add recording artists or band contacts to unlock AI Insights, Follow-up Generation, and CRM tracking."
              action={
                isStaff && isConfigured ? (
                  <Button onClick={openCreateModal}>
                    <Plus weight="bold" className="size-3.5" />
                    Add First Artist
                  </Button>
                ) : undefined
              }
            />
          ) : filteredArtists.length === 0 ? (
            <EmptyState
              title="No matching artists"
              description="No artists match your current search query or status filter."
            />
          ) : (
            <StaggerList className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredArtists.map((artist) => {
                const artistBookingsCount = bookings.filter(
                  (b) => b.artist_id === artist.id
                ).length
                const artistProjectsCount = projects.filter(
                  (p) => p.artist_id === artist.id
                ).length
                const artistInteractionsCount = localInteractions.filter(
                  (i) => i.artist_id === artist.id
                ).length
                const artistUnpaidCount = canViewInvoices
                  ? invoices.filter(
                      (inv) => inv.artist_id === artist.id && inv.status === 'unpaid'
                    ).length
                  : 0

                return (
                  <StaggerItem key={artist.id}>
                    <Card className="flex h-full flex-col justify-between transition-colors hover:border-accent-600/35">
                      <CardContent className="p-5 space-y-4">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openArtistWorkspace(artist.id, 'insights')}
                            className="flex items-center gap-3 text-left group cursor-pointer min-w-0"
                          >
                            <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-accent-600/30 bg-accent-600/15 font-mono text-xs font-bold text-accent-400">
                              {artist.name
                                .split(' ')
                                .map((w) => w[0])
                                .join('')
                                .slice(0, 2)
                                .toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-text-primary group-hover:text-accent-400 transition-colors">
                                {artist.name}
                              </p>
                              <p className="truncate text-xs text-text-secondary">
                                {artist.genre || 'General'}
                              </p>
                            </div>
                          </button>

                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <StatusBadge status={artist.status || 'new'} />
                            {artist.profile_id ? (
                              <Badge variant="gold" className="text-[9px]">
                                Portal Linked
                              </Badge>
                            ) : (
                              <span className="text-[10px] text-text-muted">Standard</span>
                            )}
                          </div>
                        </div>

                        {(artist.email || artist.phone) && (
                          <div className="space-y-1.5 text-xs text-text-muted">
                            {artist.email && (
                              <div className="flex items-center gap-2 min-w-0">
                                <EnvelopeSimple
                                  weight="regular"
                                  className="size-3.5 shrink-0"
                                />
                                <span className="truncate">{artist.email}</span>
                              </div>
                            )}
                            {artist.phone && (
                              <div className="flex items-center gap-2">
                                <Phone weight="regular" className="size-3.5 shrink-0" />
                                <span className="font-mono text-[11px]">{artist.phone}</span>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1.5 font-mono text-[10px] tabular-nums">
                          <span className="rounded-md border border-border-subtle bg-bg-surface px-2 py-0.5 text-text-secondary">
                            {artistBookingsCount} Bookings
                          </span>
                          <span className="rounded-md border border-border-subtle bg-bg-surface px-2 py-0.5 text-text-secondary">
                            {artistProjectsCount} Projects
                          </span>
                          <span className="rounded-md border border-border-subtle bg-bg-surface px-2 py-0.5 text-text-secondary">
                            {artistInteractionsCount} Notes
                          </span>
                          {artistUnpaidCount > 0 && (
                            <Badge variant="destructive" className="text-[9px]">
                              {artistUnpaidCount} Unpaid
                            </Badge>
                          )}
                        </div>
                      </CardContent>

                      {isStaff && isConfigured && (
                        <CardFooter className="flex-wrap gap-2 bg-bg-surface/35 px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => openArtistWorkspace(artist.id, 'insights')}
                              className="border-accent-600/30 text-accent-400 hover:bg-accent-600/12"
                            >
                              <Sparkle weight="fill" className="size-3" />
                              AI Insights
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => openArtistWorkspace(artist.id, 'follow-up')}
                              className="border-magenta/30 text-rose hover:bg-magenta/12"
                            >
                              Follow-up
                            </Button>
                          </div>

                          <div className="flex items-center gap-1">
                            {artist.profile_id && isOwnerOrAdmin && (
                              <Button
                                type="button"
                                size="icon-xs"
                                variant="ghost"
                                onClick={() => handleUnlinkProfile(artist.id, artist.name)}
                                aria-label={`Unlink portal for ${artist.name}`}
                                className="text-status-warning hover:bg-status-warning/10"
                              >
                                <LinkBreak weight="bold" className="size-3.5" />
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="icon-xs"
                              variant="ghost"
                              onClick={() => openEditModal(artist)}
                              aria-label={`Edit ${artist.name}`}
                            >
                              <PencilSimple weight="bold" className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="icon-xs"
                              variant="ghost"
                              onClick={() => handleDelete(artist.id, artist.name)}
                              aria-label={`Delete ${artist.name}`}
                              className="text-text-muted hover:text-status-error hover:bg-status-error/10"
                            >
                              <Trash weight="bold" className="size-3.5" />
                            </Button>
                          </div>
                        </CardFooter>
                      )}
                    </Card>
                  </StaggerItem>
                )
              })}
            </StaggerList>
          )}
        </TabsContent>

        {/* ── TAB 2: AI RECOMMENDATIONS ──────────────────────────────────────── */}
        <TabsContent value="recommendations">
          <CrmRecommendationsPanel
            studioName={studioName}
            artistsCount={artists.length}
            isConfigured={isConfigured}
            onOpenArtist={(artistId, tab) => openArtistWorkspace(artistId, tab || 'insights')}
          />
        </TabsContent>

        {/* ── TAB 3: ACCESS REQUESTS ─────────────────────────────────────────── */}
        <TabsContent value="requests" className="space-y-4">
          {accessRequests.length === 0 ? (
            <EmptyState
              icon={<UsersThree weight="duotone" className="size-6" />}
              title="No Access Requests"
              description="When artists register via the public portal, their pending access requests appear here for Owner or Admin review."
            />
          ) : (
            <div className="space-y-3">
              {accessRequests.map((req) => (
                <Card key={req.id}>
                  <CardContent className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-text-primary">
                          {req.requested_artist_name}
                        </span>
                        <StatusBadge status={req.status} />
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
                        {req.genre && (
                          <span>
                            Genre: <strong className="text-text-secondary">{req.genre}</strong>
                          </span>
                        )}
                        {req.phone && (
                          <span>
                            Phone:{' '}
                            <strong className="font-mono text-text-secondary">
                              {req.phone}
                            </strong>
                          </span>
                        )}
                        <span>
                          Submitted{' '}
                          {new Date(req.created_at).toLocaleDateString('en-IN', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                      </div>
                      {req.notes && (
                        <p className="mt-1 rounded-lg border border-border-subtle bg-bg-surface/60 px-3 py-2 text-xs italic text-text-secondary">
                          &ldquo;{req.notes}&rdquo;
                        </p>
                      )}
                    </div>

                    {req.status === 'pending' && isOwnerOrAdmin ? (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          onClick={() => handleApproveRequest(req.id)}
                          disabled={isPending}
                        >
                          Approve &amp; Create Artist
                        </Button>

                        {artists.filter((a) => !a.profile_id).length > 0 && (
                          <FormSelect
                            defaultValue=""
                            onChange={(e) => {
                              if (e.target.value) {
                                handleApproveRequest(req.id, e.target.value)
                              }
                            }}
                            disabled={isPending}
                            className="h-8 text-xs w-auto min-w-[180px]"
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
                          </FormSelect>
                        )}

                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => handleRejectRequest(req.id)}
                          disabled={isPending}
                        >
                          Decline
                        </Button>
                      </div>
                    ) : (
                      <span className="font-mono text-xs text-text-muted">
                        Resolved{' '}
                        {req.reviewed_at
                          ? new Date(req.reviewed_at).toLocaleDateString('en-IN')
                          : ''}
                      </span>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Artist Detail & AI Workspace Sheet Drawer */}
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

      {/* Accessible Base UI Dialog for Create / Edit Artist */}
      <Dialog
        open={isModalOpen}
        onOpenChange={(open) => {
          if (!open) closeModal()
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingArtist ? 'Edit Artist Profile' : 'Add Studio Artist'}</DialogTitle>
            <DialogDescription>
              Maintain contact details and CRM status for bookings, projects, and AI insights.
            </DialogDescription>
          </DialogHeader>

          {formState.error && (
            <div className="mt-4 rounded-lg border border-status-error/30 bg-status-error/10 p-3 text-xs text-status-error">
              {formState.error}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              handleSubmit(data)
            }}
            className="mt-4 space-y-4"
          >
            {editingArtist && <input type="hidden" name="id" value={editingArtist.id} />}
            <div>
              <FieldLabel htmlFor="artist-name" required>
                Artist / Band Name
              </FieldLabel>
              <Input
                id="artist-name"
                name="name"
                type="text"
                required
                defaultValue={editingArtist?.name || ''}
                placeholder="e.g. Arijit Vocal Ensemble"
              />
            </div>

            <div>
              <FieldLabel htmlFor="artist-genre">Primary Genre</FieldLabel>
              <Input
                id="artist-genre"
                name="genre"
                type="text"
                defaultValue={editingArtist?.genre || ''}
                placeholder="e.g. Indie Rock / Carnatic Fusion"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="artist-email">Email</FieldLabel>
                <Input
                  id="artist-email"
                  name="email"
                  type="email"
                  defaultValue={editingArtist?.email || ''}
                  placeholder="artist@example.com"
                />
              </div>
              <div>
                <FieldLabel htmlFor="artist-phone">Phone</FieldLabel>
                <Input
                  id="artist-phone"
                  name="phone"
                  type="tel"
                  defaultValue={editingArtist?.phone || ''}
                  placeholder="+91 98765 43210"
                />
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="artist-status">CRM Status</FieldLabel>
              <FormSelect
                id="artist-status"
                name="status"
                defaultValue={editingArtist?.status || 'new'}
              >
                <option value="new">New Inquiry</option>
                <option value="active">Active Client</option>
                <option value="inactive">Inactive</option>
              </FormSelect>
            </div>

            <DialogFooter>
              <Button type="button" variant="secondary" onClick={closeModal}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending
                  ? 'Saving...'
                  : editingArtist
                  ? 'Save Changes'
                  : 'Create Artist'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
    </FadeIn>
  )
}
