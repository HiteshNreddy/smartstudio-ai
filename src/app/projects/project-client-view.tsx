'use client'

import { useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import {
  CalendarBlank,
  CheckCircle,
  DownloadSimple,
  FolderOpen,
  MagnifyingGlass,
  MusicNotes,
  PencilSimple,
  Play,
  Plus,
  SpinnerGap,
  Trash,
  UploadSimple,
  WarningCircle,
} from '@phosphor-icons/react'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { EmptyState } from '@/components/shared/empty-state'
import { KPICard } from '@/components/shared/kpi-card'
import { StaggerItem, StaggerList } from '@/components/shared/motion'
import { PageHeader } from '@/components/shared/page-header'
import { StatusBadge } from '@/components/shared/status-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Database, ProjectStatus, UserRole } from '@/lib/supabase/database.types'
import { formatFileSize } from '@/lib/audio/analysis'
import {
  createProjectAction,
  deleteDeliverableAction,
  deleteProjectAction,
  getDeliverableSignedUrlAction,
  updateProjectAction,
  uploadDeliverableAction,
  type ProjectActionState,
} from './actions'

type ProjectRow = Database['public']['Tables']['projects']['Row']
type ArtistRow = Database['public']['Tables']['artists']['Row']
type DeliverableRow = Database['public']['Tables']['project_deliverables']['Row']

export interface ProjectWithArtist extends ProjectRow {
  artists?: { name: string } | null
}

interface ProjectClientViewProps {
  projects: ProjectWithArtist[]
  artists: ArtistRow[]
  deliverables?: DeliverableRow[]
  isConfigured: boolean
  userRole?: UserRole
}

const PROGRESS_COLOR: Record<ProjectStatus, string> = {
  'in-progress': 'bg-status-info',
  mixing: 'bg-accent-400',
  mastering: 'bg-status-warning',
  delivered: 'bg-status-success',
  'on-hold': 'bg-text-muted',
}

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All Projects' },
  { value: 'in-progress', label: 'In Progress' },
  { value: 'mixing', label: 'Mixing' },
  { value: 'mastering', label: 'Mastering' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'on-hold', label: 'On Hold' },
]

export default function ProjectClientView({
  projects,
  artists,
  deliverables = [],
  isConfigured,
  userRole,
}: ProjectClientViewProps) {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingProject, setEditingProject] = useState<ProjectWithArtist | null>(null)
  const [pendingDeleteProject, setPendingDeleteProject] = useState<ProjectWithArtist | null>(null)
  const [filterStatus, setFilterStatus] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [formState, setFormState] = useState<ProjectActionState>({})
  const [isPending, startTransition] = useTransition()

  // Controlled fields inside Create / Edit Dialog
  const [modalTitle, setModalTitle] = useState('')
  const [modalArtistId, setModalArtistId] = useState('')
  const [modalType, setModalType] = useState('Single')
  const [modalStatus, setModalStatus] = useState<ProjectStatus>('in-progress')
  const [modalProgress, setModalProgress] = useState(0)
  const [modalTracks, setModalTracks] = useState(1)
  const [modalDeadline, setModalDeadline] = useState('')

  // Persistent Deliverables & Stems state
  const [deliverablesProject, setDeliverablesProject] = useState<ProjectWithArtist | null>(null)
  const [deliverablesList, setDeliverablesList] = useState<DeliverableRow[]>(deliverables)
  const [newDeliverableName, setNewDeliverableName] = useState('')
  const [newDeliverableType, setNewDeliverableType] = useState('Master WAV')
  const [uploadingDeliverable, setUploadingDeliverable] = useState(false)
  const [pendingDeleteDeliverable, setPendingDeleteDeliverable] = useState<DeliverableRow | null>(
    null
  )
  const [previewAudioUrl, setPreviewAudioUrl] = useState<{
    id: string
    name: string
    url: string
  } | null>(null)
  const [loadingUrlId, setLoadingUrlId] = useState<string | null>(null)
  const deliverableFileRef = useRef<HTMLInputElement>(null)

  const isStaff = userRole === 'owner' || userRole === 'admin' || userRole === 'engineer'

  const openCreateModal = () => {
    setEditingProject(null)
    setModalTitle('')
    setModalArtistId(artists[0]?.id || '')
    setModalType('Single')
    setModalStatus('in-progress')
    setModalProgress(0)
    setModalTracks(1)
    setModalDeadline('')
    setFormState({})
    setIsModalOpen(true)
  }

  const openEditModal = (project: ProjectWithArtist) => {
    setEditingProject(project)
    setModalTitle(project.title)
    setModalArtistId(project.artist_id)
    setModalType(project.type || 'Single')
    setModalStatus((project.status as ProjectStatus) || 'in-progress')
    setModalProgress(project.progress ?? 0)
    setModalTracks(project.tracks ?? 1)
    setModalDeadline(
      project.deadline ? new Date(project.deadline).toISOString().split('T')[0] : ''
    )
    setFormState({})
    setIsModalOpen(true)
  }

  const closeModal = () => {
    setIsModalOpen(false)
    setEditingProject(null)
    setFormState({})
  }

  const handleSubmit = (formData: FormData) => {
    startTransition(async () => {
      const res = editingProject
        ? await updateProjectAction({}, formData)
        : await createProjectAction({}, formData)

      if (res.error) {
        setFormState(res)
        toast.error(res.error)
      } else {
        closeModal()
        toast.success(editingProject ? 'Project updated' : 'Project created')
      }
    })
  }

  const confirmDeleteProject = () => {
    if (!pendingDeleteProject) return
    const target = pendingDeleteProject
    startTransition(async () => {
      const formData = new FormData()
      formData.set('id', target.id)
      const res = await deleteProjectAction({}, formData)
      setPendingDeleteProject(null)
      if (res.error) {
        toast.error(res.error)
      } else {
        setDeliverablesList((prev) => prev.filter((d) => d.project_id !== target.id))
        toast.success(`Project "${target.title}" deleted`)
      }
    })
  }

  const handleDeliverableUpload = async (file: File) => {
    if (!deliverablesProject || uploadingDeliverable) return
    setUploadingDeliverable(true)
    try {
      const fd = new FormData()
      fd.append('projectId', deliverablesProject.id)
      fd.append('deliverableType', newDeliverableType)
      if (newDeliverableName.trim()) {
        fd.append('customName', newDeliverableName.trim())
      }
      fd.append('file', file)

      const res = await uploadDeliverableAction(fd)
      if (res.error || !res.deliverable) {
        toast.error(res.error || 'Failed to upload deliverable.')
      } else {
        setDeliverablesList((prev) => [res.deliverable!, ...prev])
        setNewDeliverableName('')
        toast.success(`Uploaded "${res.deliverable.file_name}"`)
      }
    } finally {
      setUploadingDeliverable(false)
      if (deliverableFileRef.current) {
        deliverableFileRef.current.value = ''
      }
    }
  }

  const handleDeliverableDownload = async (item: DeliverableRow) => {
    setLoadingUrlId(item.id)
    try {
      const res = await getDeliverableSignedUrlAction(item.storage_path)
      if (res.error || !res.signedUrl) {
        toast.error(res.error || 'Failed to generate download link.')
        return
      }
      const a = document.createElement('a')
      a.href = res.signedUrl
      a.download = item.file_name
      a.rel = 'noopener noreferrer'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    } finally {
      setLoadingUrlId(null)
    }
  }

  const handleDeliverablePreview = async (item: DeliverableRow) => {
    setLoadingUrlId(item.id)
    try {
      const res = await getDeliverableSignedUrlAction(item.storage_path)
      if (res.error || !res.signedUrl) {
        toast.error(res.error || 'Failed to load audio preview.')
        return
      }
      setPreviewAudioUrl({ id: item.id, name: item.file_name, url: res.signedUrl })
    } finally {
      setLoadingUrlId(null)
    }
  }

  const confirmDeleteDeliverable = () => {
    if (!pendingDeleteDeliverable) return
    const target = pendingDeleteDeliverable
    startTransition(async () => {
      const res = await deleteDeliverableAction(target.id)
      setPendingDeleteDeliverable(null)
      if (res.error) {
        toast.error(res.error)
      } else {
        setDeliverablesList((prev) => prev.filter((d) => d.id !== target.id))
        if (previewAudioUrl?.id === target.id) {
          setPreviewAudioUrl(null)
        }
        toast.success(`Removed "${target.file_name}"`)
      }
    })
  }

  const filteredProjects = projects.filter((p) => {
    const matchesFilter = filterStatus === 'all' || p.status === filterStatus
    const artistName = p.artists?.name || ''
    const q = searchQuery.trim().toLowerCase()
    const matchesSearch =
      !q ||
      p.title.toLowerCase().includes(q) ||
      artistName.toLowerCase().includes(q) ||
      (p.type || '').toLowerCase().includes(q)
    return matchesFilter && matchesSearch
  })

  const counts: Record<string, number> = {
    all: projects.length,
    'in-progress': projects.filter((p) => p.status === 'in-progress').length,
    mixing: projects.filter((p) => p.status === 'mixing').length,
    mastering: projects.filter((p) => p.status === 'mastering').length,
    delivered: projects.filter((p) => p.status === 'delivered').length,
    'on-hold': projects.filter((p) => p.status === 'on-hold').length,
  }

  const activeProductionCount =
    counts['in-progress'] + counts['mixing'] + counts['mastering']

  const currentDeliverables = deliverablesProject
    ? deliverablesList.filter((d) => d.project_id === deliverablesProject.id)
    : []

  return (
    <div className="space-y-6">
      {!isConfigured && (
        <Card className="border-status-warning/40 bg-status-warning/10">
          <CardContent className="flex items-start gap-3 p-4">
            <WarningCircle weight="fill" className="mt-0.5 size-5 shrink-0 text-status-warning" />
            <div>
              <p className="text-sm font-semibold text-status-warning">
                Supabase Environment Unconfigured
              </p>
              <p className="mt-0.5 text-xs text-text-secondary">
                Supply credentials in <code className="font-mono text-accent-400">.env.local</code>{' '}
                to enable production tracking and deliverables storage.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <PageHeader
        title="Production Projects"
        badge={
          <Badge variant="gold" className="font-mono">
            {projects.length} {projects.length === 1 ? 'Project' : 'Projects'}
          </Badge>
        }
        description="Track recording, mixing, and mastering milestones from intake to master delivery."
        actions={
          isStaff && isConfigured ? (
            <Button onClick={openCreateModal}>
              <Plus weight="bold" className="size-4" />
              New Project
            </Button>
          ) : undefined
        }
      />

      {/* Production Summary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KPICard
          label="Total Projects"
          value={projects.length}
          iconName="projects"
          subtitle={`${artists.length} studio ${artists.length === 1 ? 'artist' : 'artists'}`}
        />
        <KPICard
          label="Active in Production"
          value={activeProductionCount}
          iconName="waveform"
          accent="gold"
          subtitle={`${counts.mixing} mixing · ${counts.mastering} mastering`}
        />
        <KPICard
          label="Delivered Masters"
          value={counts.delivered}
          iconName="chart"
          accent="success"
          subtitle={`${deliverablesList.length} stored deliverables`}
        />
      </div>

      {/* Filter Tabs + Search Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs value={filterStatus} onValueChange={setFilterStatus}>
          <TabsList className="flex h-auto flex-wrap gap-1">
            {STATUS_FILTERS.map((f) => (
              <TabsTrigger key={f.value} value={f.value} className="gap-1.5 px-2.5 py-1 text-xs">
                <span>{f.label}</span>
                <span className="font-mono text-[10px] text-text-muted">
                  {counts[f.value] ?? 0}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="relative w-full lg:w-72">
          <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
          <Input
            type="text"
            placeholder="Search projects or artists..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {/* Projects Grid */}
      {filteredProjects.length === 0 ? (
        <EmptyState
          icon={<MusicNotes weight="duotone" className="size-6 text-accent-400" />}
          title={projects.length === 0 ? 'No studio projects yet' : 'No projects match this filter'}
          description={
            projects.length === 0
              ? 'Create a recording, mixing, or mastering project to track milestones and deliverable files.'
              : 'Adjust the stage filter or clear your search query to view matching projects.'
          }
          action={
            isStaff && isConfigured && projects.length === 0 ? (
              <Button onClick={openCreateModal}>
                <Plus weight="bold" className="size-4" />
                Create First Project
              </Button>
            ) : undefined
          }
        />
      ) : (
        <StaggerList className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredProjects.map((project) => {
            const artistName = project.artists?.name || 'Unassigned Artist'
            const statusKey = (project.status as ProjectStatus) || 'in-progress'
            const progress = Math.max(0, Math.min(100, project.progress ?? 0))
            const progressBarClass = PROGRESS_COLOR[statusKey] || 'bg-accent-400'
            const projectDeliverableCount = deliverablesList.filter(
              (d) => d.project_id === project.id
            ).length
            const formattedDeadline = project.deadline
              ? new Date(project.deadline).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : null

            return (
              <StaggerItem key={project.id}>
                <Card className="flex h-full flex-col transition-colors hover:border-border-strong">
                  <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge status={project.status || 'in-progress'} />
                            {project.type && (
                              <Badge variant="outline" className="text-[10px]">
                                {project.type}
                              </Badge>
                            )}
                          </div>
                          <h3 className="mt-2.5 truncate text-base font-semibold tracking-tight text-text-primary">
                            {project.title}
                          </h3>
                          <p className="mt-0.5 truncate text-xs text-text-secondary">
                            {artistName}
                          </p>
                        </div>
                      </div>

                      {/* Progress Meter */}
                      <div className="mt-4 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-text-tertiary">Production Progress</span>
                          <span className="font-mono font-semibold tabular-nums text-text-primary">
                            {progress}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-elevated">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${progressBarClass}`}
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>

                      {/* Metadata Row */}
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
                        <span className="inline-flex items-center gap-1.5 font-mono">
                          <MusicNotes className="size-3.5 text-text-tertiary" />
                          {project.tracks ?? 1} {(project.tracks ?? 1) === 1 ? 'track' : 'tracks'}
                        </span>
                        {formattedDeadline ? (
                          <span className="inline-flex items-center gap-1.5 font-mono">
                            <CalendarBlank className="size-3.5 text-text-tertiary" />
                            Due {formattedDeadline}
                          </span>
                        ) : (
                          <span className="text-text-muted">No deadline set</span>
                        )}
                      </div>
                    </div>

                    {/* Footer Actions */}
                    <div className="flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setPreviewAudioUrl(null)
                          setDeliverablesProject(project)
                        }}
                      >
                        <FolderOpen className="size-3.5" />
                        Deliverables ({projectDeliverableCount})
                      </Button>

                      {isStaff && isConfigured && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${project.title}`}
                            onClick={() => openEditModal(project)}
                          >
                            <PencilSimple className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${project.title}`}
                            onClick={() => setPendingDeleteProject(project)}
                            className="text-text-muted hover:text-status-error"
                          >
                            <Trash className="size-4" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </StaggerItem>
            )
          })}
        </StaggerList>
      )}

      {/* Create / Edit Project Dialog */}
      <Dialog
        open={isModalOpen}
        onOpenChange={(open) => {
          if (!open) closeModal()
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingProject ? 'Edit Project' : 'New Studio Project'}</DialogTitle>
            <DialogDescription>
              Configure release type, stage, progress percentage, and delivery target date.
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
              handleSubmit(new FormData(e.currentTarget))
            }}
            className="mt-4 space-y-4"
          >
            {editingProject && <input type="hidden" name="id" value={editingProject.id} />}

            <div>
              <FieldLabel htmlFor="project-title" required>
                Project Title
              </FieldLabel>
              <Input
                id="project-title"
                name="title"
                required
                value={modalTitle}
                onChange={(e) => setModalTitle(e.target.value)}
                placeholder="e.g. Midnight Echoes EP"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="project-artist" required>
                  Artist
                </FieldLabel>
                <FormSelect
                  id="project-artist"
                  name="artist_id"
                  required
                  value={modalArtistId}
                  onChange={(e) => setModalArtistId(e.target.value)}
                >
                  {artists.map((artist) => (
                    <option key={artist.id} value={artist.id}>
                      {artist.name}
                    </option>
                  ))}
                </FormSelect>
              </div>

              <div>
                <FieldLabel htmlFor="project-type">Format / Scope</FieldLabel>
                <FormSelect
                  id="project-type"
                  name="type"
                  value={modalType}
                  onChange={(e) => setModalType(e.target.value)}
                >
                  <option value="Single">Single</option>
                  <option value="EP">EP</option>
                  <option value="Album">Album</option>
                  <option value="Mixing">Mixing Only</option>
                  <option value="Mastering">Mastering Only</option>
                  <option value="Podcast / Voice">Podcast / Voice</option>
                </FormSelect>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <FieldLabel htmlFor="project-status">Stage</FieldLabel>
                <FormSelect
                  id="project-status"
                  name="status"
                  value={modalStatus}
                  onChange={(e) => setModalStatus(e.target.value as ProjectStatus)}
                >
                  <option value="in-progress">In Progress</option>
                  <option value="mixing">Mixing</option>
                  <option value="mastering">Mastering</option>
                  <option value="delivered">Delivered</option>
                  <option value="on-hold">On Hold</option>
                </FormSelect>
              </div>

              <div>
                <FieldLabel htmlFor="project-tracks">Tracks</FieldLabel>
                <Input
                  id="project-tracks"
                  name="tracks"
                  type="number"
                  min={1}
                  max={99}
                  value={modalTracks}
                  onChange={(e) => setModalTracks(parseInt(e.target.value, 10) || 1)}
                  className="font-mono"
                />
              </div>

              <div>
                <FieldLabel htmlFor="project-deadline">Target Deadline</FieldLabel>
                <Input
                  id="project-deadline"
                  name="deadline"
                  type="date"
                  value={modalDeadline}
                  onChange={(e) => setModalDeadline(e.target.value)}
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <FieldLabel htmlFor="project-progress" className="mb-0">
                  Completion Progress
                </FieldLabel>
                <span className="font-mono text-xs font-semibold text-accent-400">
                  {modalProgress}%
                </span>
              </div>
              <input
                id="project-progress"
                name="progress"
                type="range"
                min={0}
                max={100}
                step={5}
                value={modalProgress}
                onChange={(e) => setModalProgress(parseInt(e.target.value, 10) || 0)}
                className="w-full accent-accent-500 cursor-pointer"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeModal}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending
                  ? 'Saving...'
                  : editingProject
                  ? 'Save Changes'
                  : 'Create Project'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Persistent Deliverables & Stems Dialog */}
      <Dialog
        open={deliverablesProject !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeliverablesProject(null)
            setPreviewAudioUrl(null)
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          {deliverablesProject && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <FolderOpen weight="duotone" className="size-5 text-accent-400" />
                  Deliverables & Stems — {deliverablesProject.title}
                </DialogTitle>
                <DialogDescription>
                  Private studio files stored in Supabase Storage for{' '}
                  {deliverablesProject.artists?.name || 'this artist'}. Access uses short-lived signed URLs.
                </DialogDescription>
              </DialogHeader>

              <div className="mt-4 max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {currentDeliverables.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border-default bg-bg-surface/30 p-6 text-center text-xs text-text-muted">
                    No deliverables uploaded to this project yet. Upload a WAV, MP3, FLAC, AAC, or ZIP stems archive below.
                  </div>
                ) : (
                  currentDeliverables.map((item) => {
                    const isAudio = item.mime_type.startsWith('audio/')
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between gap-3 rounded-lg border border-border-subtle bg-bg-surface/60 p-3.5 sm:flex-row sm:items-center"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-accent-500/20 bg-accent-500/10 text-accent-400">
                            <MusicNotes weight="duotone" className="size-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-text-primary">
                              {item.file_name}
                            </p>
                            <p className="mt-0.5 font-mono text-[10px] text-text-muted">
                              {item.deliverable_type} · {formatFileSize(item.file_size_bytes)}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-auto">
                          <Badge variant="success" className="text-[10px]">
                            <CheckCircle className="size-3" />
                            {item.status}
                          </Badge>
                          {isAudio && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              disabled={loadingUrlId === item.id}
                              onClick={() => handleDeliverablePreview(item)}
                            >
                              <Play className="size-3.5" />
                              Play
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            disabled={loadingUrlId === item.id}
                            onClick={() => handleDeliverableDownload(item)}
                          >
                            {loadingUrlId === item.id ? (
                              <SpinnerGap className="size-3.5 animate-spin" />
                            ) : (
                              <DownloadSimple className="size-3.5" />
                            )}
                            Download
                          </Button>
                          {isStaff && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              aria-label={`Delete ${item.file_name}`}
                              onClick={() => setPendingDeleteDeliverable(item)}
                              className="text-text-muted hover:text-status-error"
                            >
                              <Trash className="size-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })
                )}
              </div>

              {previewAudioUrl && (
                <div className="mt-3 rounded-lg border border-accent-500/30 bg-bg-surface p-3">
                  <p className="mb-1.5 truncate font-mono text-[11px] text-accent-400">
                    Playing: {previewAudioUrl.name}
                  </p>
                  <audio controls src={previewAudioUrl.url} className="h-9 w-full" />
                </div>
              )}

              {/* Upload Real Deliverable */}
              {isStaff && (
                <div className="mt-4 rounded-xl border border-dashed border-border-default bg-bg-surface/40 p-4">
                  <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                    <UploadSimple className="size-4 text-accent-400" />
                    Upload Deliverable to Private Storage (Max 100 MB)
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <Input
                        type="text"
                        placeholder="Optional label (defaults to file name)"
                        value={newDeliverableName}
                        onChange={(e) => setNewDeliverableName(e.target.value)}
                        className="h-9 text-xs"
                      />
                    </div>
                    <FormSelect
                      value={newDeliverableType}
                      onChange={(e) => setNewDeliverableType(e.target.value)}
                      className="h-9 text-xs"
                    >
                      <option value="Master WAV">Master WAV</option>
                      <option value="Instrumental">Instrumental</option>
                      <option value="Radio Edit">Radio Edit</option>
                      <option value="Stems ZIP">Stems ZIP</option>
                    </FormSelect>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <input
                      ref={deliverableFileRef}
                      type="file"
                      accept=".wav,.mp3,.flac,.aac,.zip,audio/*"
                      id="deliverable-file-input"
                      disabled={uploadingDeliverable}
                      className="cursor-pointer text-xs text-text-muted file:mr-3 file:rounded-lg file:border file:border-border-default file:bg-bg-elevated file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-text-primary hover:file:bg-bg-hover disabled:opacity-50"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) {
                          handleDeliverableUpload(file)
                        }
                      }}
                    />
                    {uploadingDeliverable && (
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs text-accent-400">
                        <SpinnerGap className="size-3.5 animate-spin" />
                        Uploading to bucket...
                      </span>
                    )}
                  </div>
                </div>
              )}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDeliverablesProject(null)
                    setPreviewAudioUrl(null)
                  }}
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pendingDeleteProject !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteProject(null)
        }}
        title={`Delete project "${pendingDeleteProject?.title ?? ''}"?`}
        description="This permanently removes this production project and its deliverables from your studio."
        confirmLabel="Delete Project"
        isPending={isPending}
        onConfirm={confirmDeleteProject}
      />

      <ConfirmDialog
        open={pendingDeleteDeliverable !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteDeliverable(null)
        }}
        title={`Delete deliverable "${pendingDeleteDeliverable?.file_name ?? ''}"?`}
        description="This permanently removes the file from Supabase Storage and the project deliverables list."
        confirmLabel="Delete Deliverable"
        isPending={isPending}
        onConfirm={confirmDeleteDeliverable}
      />
    </div>
  )
}
