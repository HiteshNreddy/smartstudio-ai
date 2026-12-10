'use client'

import { useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import {
  ArrowSquareOut,
  ArrowsClockwise,
  Check,
  Copy,
  Database as DatabaseIcon,
  LinkBreak,
  PaperPlaneTilt,
  PencilSimple,
  Plus,
  Sparkle,
  SpinnerGap,
  Trash,
} from '@phosphor-icons/react'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { EmptyState } from '@/components/shared/empty-state'
import { FadeIn } from '@/components/shared/motion'
import { StatusBadge } from '@/components/shared/status-badge'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input, Textarea } from '@/components/ui/input'
import { FieldLabel, FormSelect } from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
import type { Database, InteractionType, UserRole } from '@/lib/supabase/database.types'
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

export interface ArtistBookingSummary
  extends Pick<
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
  { label: string; variant: BadgeProps['variant'] }
> = {
  call: { label: 'Call', variant: 'gold' },
  meeting: { label: 'Meeting', variant: 'magenta' },
  whatsapp: { label: 'WhatsApp', variant: 'success' },
  email: { label: 'Email', variant: 'info' },
  note: { label: 'Note', variant: 'default' },
}

const ENGAGEMENT_BADGE_VARIANT: Record<EngagementStatus, BadgeProps['variant']> = {
  Active: 'success',
  Warm: 'gold',
  'At Risk': 'destructive',
  'New Inquiry': 'magenta',
  Inactive: 'default',
  'Insufficient Data': 'outline',
}

const PURPOSE_PRESETS = [
  'Booking Check-in',
  'Project Status Update',
  'Invoice Follow-up',
  'Re-engagement',
  'Mastering & Mix Review',
]

function formatTimestamp(iso?: string | null) {
  if (!iso) return 'Unknown'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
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
  const [recipientInput, setRecipientInput] = useState<string>(
    () => (artist.phone || artist.email || '')
  )
  const [sendApprovalOpen, setSendApprovalOpen] = useState(false)
  const [isSendingMessage, setIsSendingMessage] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [whatsappFallbackUrl, setWhatsappFallbackUrl] = useState<string | null>(null)
  const [pendingIdempotencyKey, setPendingIdempotencyKey] = useState<string>('')
  const [lastSendResult, setLastSendResult] = useState<{
    status: 'sent' | 'failed' | 'opened_fallback'
    interactionId?: string
    providerMessageId?: string | null
    error?: string | null
  } | null>(null)

  // Interaction Timeline state
  const [interactionType, setInteractionType] = useState<InteractionType>('call')
  const [interactionNotes, setInteractionNotes] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')
  const [interactionError, setInteractionError] = useState<string | null>(null)
  const [pendingDeleteInteractionId, setPendingDeleteInteractionId] = useState<string | null>(
    null
  )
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
      toast.success(`AI insights generated for ${artist.name}`)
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
      setRecipientInput(
        json.draft.channel === 'Email' ? artist.email || '' : artist.phone || ''
      )
      setPendingIdempotencyKey(
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${artist.id}-${Date.now()}`
      )
      setSendError(null)
      setWhatsappFallbackUrl(null)
      setLastSendResult(null)
      toast.success(`${json.draft.channel} follow-up draft ready for review`)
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
      toast.success('Copied message draft to clipboard')
      setTimeout(() => setCopiedState('idle'), 2000)
    } catch {
      setFollowUpError({
        message: 'Clipboard copy was blocked by browser permissions. Please copy manually.',
        retryable: false,
      })
    }
  }

  const executeApprovedSend = async (retryInteractionId?: string) => {
    if (isSendingMessage || !followUpResult) return
    setIsSendingMessage(true)
    setSendError(null)
    setWhatsappFallbackUrl(null)

    try {
      const res = await fetch(`/api/crm/artists/${encodeURIComponent(artist.id)}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: followUpResult.channel,
          recipient: recipientInput.trim(),
          subject: followUpResult.channel === 'Email' ? editableSubject.trim() : undefined,
          message: editableMessage.trim(),
          approved: true,
          idempotencyKey: pendingIdempotencyKey || undefined,
          retryInteractionId,
        }),
      })

      const json = (await res.json()) as {
        ok?: boolean
        error?: string
        fallbackAvailable?: boolean
        whatsappWebUrl?: string
        interaction?: InteractionRow
      }

      if (json.interaction) {
        onInteractionsChange([
          json.interaction,
          ...interactions.filter((item) => item.id !== json.interaction!.id),
        ])
      }

      if (!res.ok) {
        setSendError(json.error || 'Failed to send message.')
        if (json.fallbackAvailable && json.whatsappWebUrl) {
          setWhatsappFallbackUrl(json.whatsappWebUrl)
        }
        if (json.interaction) {
          setLastSendResult({
            status: 'failed',
            interactionId: json.interaction.id,
            error: json.error || 'Delivery failed',
          })
        }
        toast.error(json.error || 'Message delivery failed')
        return
      }

      setSendApprovalOpen(false)
      setLastSendResult({
        status: 'sent',
        interactionId: json.interaction?.id,
        providerMessageId: json.interaction?.provider_message_id ?? null,
      })
      toast.success(
        `${followUpResult.channel} delivered (${json.interaction?.provider_message_id || 'recorded'})`
      )
    } catch {
      setSendError('Network error while contacting delivery endpoint.')
      toast.error('Network error while sending message')
    } finally {
      setIsSendingMessage(false)
      setSendApprovalOpen(false)
    }
  }

  const handleOpenWhatsAppWebFallback = async () => {
    if (!followUpResult || isSendingMessage) return
    setIsSendingMessage(true)
    try {
      const res = await fetch(`/api/crm/artists/${encodeURIComponent(artist.id)}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: 'WhatsApp',
          recipient: recipientInput.trim(),
          message: editableMessage.trim(),
          approved: true,
          fallbackMode: 'whatsapp_web',
        }),
      })
      const json = (await res.json()) as {
        whatsappWebUrl?: string
        interaction?: InteractionRow
        error?: string
      }
      if (!res.ok || !json.whatsappWebUrl) {
        toast.error(json.error || 'Unable to prepare WhatsApp Web link.')
        return
      }
      if (json.interaction) {
        onInteractionsChange([json.interaction, ...interactions])
      }
      setLastSendResult({
        status: 'opened_fallback',
        interactionId: json.interaction?.id,
      })
      window.open(json.whatsappWebUrl, '_blank', 'noopener,noreferrer')
      toast.info('Opened WhatsApp Web draft (manual send required — delivery not confirmed by API)')
    } catch {
      toast.error('Failed to log WhatsApp Web fallback.')
    } finally {
      setIsSendingMessage(false)
    }
  }

  const handleCreateInteraction = (e: React.FormEvent) => {
    e.preventDefault()
    setInteractionError(null)

    startTransition(async () => {
      const res = await createArtistInteractionAction({
        artistId: artist.id,
        interactionType,
        notes: interactionNotes,
        followUpDate: followUpDate || null,
      })
      if (res.error) {
        setInteractionError(res.error)
        toast.error(res.error)
        return
      }
      if (res.interaction) {
        onInteractionsChange([res.interaction, ...interactions])
      }
      setInteractionNotes('')
      setFollowUpDate('')
      toast.success('Interaction logged to artist timeline')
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
        toast.error(res.error)
        return
      }
      if (res.interaction) {
        onInteractionsChange(
          interactions.map((item) => (item.id === id ? res.interaction! : item))
        )
      }
      setEditingInteractionId(null)
      toast.success('Interaction entry updated')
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
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent side="right" className="w-full max-w-4xl p-0 bg-bg-primary">
        {/* Top Artist Header */}
        <div className="border-b border-border-subtle bg-bg-secondary px-5 py-5 pr-12 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-full border border-accent-600/30 bg-accent-600/15 font-mono text-sm font-bold text-accent-400">
                {artist.name
                  .split(' ')
                  .map((w) => w[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle className="text-lg font-semibold tracking-tight text-text-primary truncate">
                    {artist.name}
                  </SheetTitle>
                  <StatusBadge status={artist.status || 'new'} />
                  {artist.profile_id && <Badge variant="gold">Portal Linked</Badge>}
                </div>
                <SheetDescription className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
                  <span>{artist.genre || 'General Genre'}</span>
                  {artist.email && <span>· {artist.email}</span>}
                  {artist.phone && <span className="font-mono">· {artist.phone}</span>}
                </SheetDescription>
              </div>
            </div>

            {isStaff && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="xs" variant="secondary" onClick={() => onEditArtist(artist)}>
                  <PencilSimple weight="bold" className="size-3.5" />
                  Edit
                </Button>
                {artist.profile_id && isOwnerOrAdmin && (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => onUnlinkPortal(artist.id, artist.name)}
                    className="border-status-warning/30 text-status-warning hover:bg-status-warning/10"
                  >
                    <LinkBreak weight="bold" className="size-3.5" />
                    Unlink
                  </Button>
                )}
                <Button
                  size="xs"
                  variant="destructive"
                  onClick={() => onDeleteArtist(artist.id, artist.name)}
                >
                  <Trash weight="bold" className="size-3.5" />
                  Delete
                </Button>
              </div>
            )}
          </div>

          {/* Grounded CRM Summary Strip */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-border-subtle bg-bg-surface/65 px-3 py-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                Bookings
              </span>
              <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary tabular-nums">
                {bookings.length}{' '}
                <span className="font-sans text-xs font-normal text-text-secondary">
                  ({upcomingBookingsCount} upcoming)
                </span>
              </p>
            </div>
            <div className="rounded-lg border border-border-subtle bg-bg-surface/65 px-3 py-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                Projects
              </span>
              <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary tabular-nums">
                {projects.length}{' '}
                <span className="font-sans text-xs font-normal text-text-secondary">
                  ({activeProjectsCount} active)
                </span>
              </p>
            </div>
            <div className="rounded-lg border border-border-subtle bg-bg-surface/65 px-3 py-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                Billing
              </span>
              {canViewInvoices ? (
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                  {unpaidInvoices.length > 0 ? (
                    <span className="text-status-error">
                      ₹{unpaidTotalInr.toLocaleString('en-IN')} due
                    </span>
                  ) : (
                    <span className="text-status-success">{invoices.length} settled</span>
                  )}
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-text-muted">Owner / Admin only</p>
              )}
            </div>
            <div className="rounded-lg border border-border-subtle bg-bg-surface/65 px-3 py-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                Interactions
              </span>
              <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary tabular-nums">
                {interactions.length}{' '}
                <span className="font-sans text-xs font-normal text-text-secondary">logged</span>
              </p>
            </div>
          </div>

          <Tabs
            value={activeTab}
            onValueChange={(v) =>
              setActiveTab(v as 'insights' | 'follow-up' | 'timeline' | 'history')
            }
            className="mt-4"
          >
            <TabsList className="w-full justify-start overflow-x-auto">
              <TabsTrigger value="insights" className="gap-1.5">
                <Sparkle weight="fill" className="size-3.5 text-rose" />
                AI Insights
              </TabsTrigger>
              <TabsTrigger value="follow-up">AI Follow-up</TabsTrigger>
              <TabsTrigger value="timeline">Timeline ({interactions.length})</TabsTrigger>
              <TabsTrigger value="history">CRM Records</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {/* Scrollable Workspace Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          <Tabs
            value={activeTab}
            onValueChange={(v) =>
              setActiveTab(v as 'insights' | 'follow-up' | 'timeline' | 'history')
            }
          >
            {/* ── TAB 1: AI INSIGHTS ────────────────────────────────────────── */}
            <TabsContent value="insights" className="space-y-5">
              <Card>
                <CardContent className="p-5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-text-primary">
                          AI Artist Intelligence
                        </h3>
                        <Badge variant="magenta">Grounded AI</Badge>
                      </div>
                      <p className="mt-1 text-xs text-text-secondary">
                        Analyzes verified bookings, projects, invoices, and interactions for{' '}
                        <strong className="text-text-primary">{artist.name}</strong> in{' '}
                        {studioName}.
                      </p>
                    </div>

                    <Button
                      onClick={handleGenerateInsights}
                      disabled={insightsLoading}
                      className="shrink-0"
                    >
                      {insightsLoading ? (
                        <>
                          <SpinnerGap weight="bold" className="size-4 animate-spin" />
                          Analyzing CRM Records...
                        </>
                      ) : insights ? (
                        <>
                          <ArrowsClockwise weight="bold" className="size-4" />
                          Regenerate Insights
                        </>
                      ) : (
                        <>
                          <Sparkle weight="fill" className="size-4" />
                          Generate Insights
                        </>
                      )}
                    </Button>
                  </div>

                  {insights && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-[11px] text-text-muted">
                      <span className="font-mono">
                        Generated {formatTimestamp(insights.generatedAt)}
                      </span>
                      <span>
                        AI synthesis based solely on verified database facts — review before outreach
                      </span>
                    </div>
                  )}
                </CardContent>
              </Card>

              {insightsError && (
                <AiErrorBanner
                  titleFallback="Unable to generate AI insights"
                  error={insightsError}
                  isRetrying={insightsLoading}
                  onRetry={handleGenerateInsights}
                />
              )}

              {insightsLoading && !insights && (
                <div className="space-y-4">
                  <Card>
                    <CardContent className="p-5 space-y-3">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-16 w-full" />
                    </CardContent>
                  </Card>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Skeleton className="h-36 w-full rounded-xl" />
                    <Skeleton className="h-36 w-full rounded-xl" />
                  </div>
                </div>
              )}

              {!insights && !insightsLoading && !insightsError && (
                <EmptyState
                  icon={<Sparkle weight="duotone" className="size-6 text-rose" />}
                  title={`Ready to analyze ${artist.name}`}
                  description="Generate a relationship summary, engagement status, business opportunities, next actions, and retention checks from verified CRM records."
                />
              )}

              {insights && (
                <FadeIn className="space-y-4">
                  <Card>
                    <CardContent className="p-5 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                          AI Relationship Summary
                        </span>
                        <Badge variant={ENGAGEMENT_BADGE_VARIANT[insights.engagementStatus]}>
                          Engagement: {insights.engagementStatus}
                        </Badge>
                      </div>
                      <p className="text-sm leading-relaxed text-text-primary">
                        {insights.relationshipSummary}
                      </p>
                      <div className="rounded-lg border border-border-subtle bg-bg-surface/70 p-3">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                          Engagement Assessment
                        </span>
                        <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                          {insights.engagementSummary}
                        </p>
                      </div>
                    </CardContent>
                  </Card>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <InsightListCard
                      title="Important Observations"
                      items={insights.importantObservations}
                      emptyText="No additional observations identified."
                      accentClass="text-accent-400"
                    />
                    <InsightListCard
                      title="Business Opportunities"
                      items={insights.businessOpportunities}
                      emptyText="Insufficient booking or project history for upsell opportunities."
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
                    <div className="rounded-xl border border-status-warning/30 bg-status-warning/8 p-4">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-status-warning">
                        Data Completeness Notes
                      </h4>
                      <ul className="mt-1.5 list-inside list-disc space-y-1 text-xs text-text-secondary">
                        {insights.insufficientDataNotes.map((note, idx) => (
                          <li key={idx}>{note}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </FadeIn>
              )}
            </TabsContent>

            {/* ── TAB 2: AI FOLLOW-UP GENERATOR ─────────────────────────────── */}
            <TabsContent value="follow-up" className="space-y-5">
              <Card>
                <CardContent className="p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-text-primary">
                        AI Follow-up Message Generator
                      </h3>
                      <p className="mt-0.5 text-xs text-text-secondary">
                        Draft editable WhatsApp or Email outreach grounded in verified CRM history.
                        Messages are never sent automatically.
                      </p>
                    </div>
                    <Badge variant="gold">Human Review Required</Badge>
                  </div>

                  <div>
                    <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                      Quick Purpose Presets
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {PURPOSE_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setPurpose(preset)}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                            purpose === preset
                              ? 'border-accent-600/40 bg-accent-600/18 text-accent-400'
                              : 'border-border-default bg-bg-surface text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                    <div>
                      <FieldLabel htmlFor="followup-purpose" required>
                        Communication Purpose
                      </FieldLabel>
                      <Input
                        id="followup-purpose"
                        type="text"
                        value={purpose}
                        onChange={(e) => setPurpose(e.target.value)}
                        placeholder="e.g. Booking Check-in"
                      />
                    </div>
                    <div>
                      <FieldLabel htmlFor="followup-tone">Preferred Tone</FieldLabel>
                      <FormSelect
                        id="followup-tone"
                        value={tone}
                        onChange={(e) => setTone(e.target.value as FollowUpTone)}
                      >
                        {VALID_FOLLOW_UP_TONES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </FormSelect>
                    </div>
                    <div>
                      <FieldLabel htmlFor="followup-channel">Channel</FieldLabel>
                      <FormSelect
                        id="followup-channel"
                        value={channel}
                        onChange={(e) => setChannel(e.target.value as FollowUpChannel)}
                      >
                        {VALID_FOLLOW_UP_CHANNELS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </FormSelect>
                    </div>
                  </div>

                  <div>
                    <FieldLabel htmlFor="followup-context">
                      Context / Reason for Contacting (Optional)
                    </FieldLabel>
                    <Textarea
                      id="followup-context"
                      rows={2}
                      value={followUpContext}
                      onChange={(e) => setFollowUpContext(e.target.value)}
                      placeholder="e.g. Checking whether they want to book Studio A for vocal overdubs next week."
                      className="min-h-[68px]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-[11px] text-text-muted">
                      Grounded strictly in verified database facts — no invented quotes or commitments.
                    </span>
                    <Button
                      type="button"
                      onClick={handleGenerateFollowUp}
                      disabled={followUpLoading}
                    >
                      {followUpLoading ? (
                        <>
                          <SpinnerGap weight="bold" className="size-4 animate-spin" />
                          Drafting Message...
                        </>
                      ) : followUpResult ? (
                        <>
                          <ArrowsClockwise weight="bold" className="size-4" />
                          Regenerate Message
                        </>
                      ) : (
                        <>
                          <Sparkle weight="fill" className="size-4" />
                          Generate Message
                        </>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {followUpError && (
                <AiErrorBanner
                  titleFallback="Unable to generate follow-up draft"
                  error={followUpError}
                  isRetrying={followUpLoading}
                  onRetry={handleGenerateFollowUp}
                />
              )}

              {followUpResult && (
                <FadeIn>
                  <Card>
                    <CardContent className="p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-text-primary">
                            Editable {followUpResult.channel} Draft
                          </span>
                          <Badge variant="default">{followUpResult.tone}</Badge>
                        </div>
                        <span className="font-mono text-[11px] text-text-muted">
                          {formatTimestamp(followUpResult.generatedAt)}
                        </span>
                      </div>

                      <div>
                        <FieldLabel htmlFor="draft-recipient" required>
                          {followUpResult.channel === 'Email'
                            ? 'Recipient Email Address'
                            : 'Recipient WhatsApp Phone (E.164, e.g. +919876543210)'}
                        </FieldLabel>
                        <Input
                          id="draft-recipient"
                          type={followUpResult.channel === 'Email' ? 'email' : 'tel'}
                          value={recipientInput}
                          onChange={(e) => setRecipientInput(e.target.value)}
                          placeholder={
                            followUpResult.channel === 'Email'
                              ? 'artist@example.com'
                              : '+919876543210'
                          }
                          className="font-mono text-xs"
                        />
                      </div>

                      {followUpResult.channel === 'Email' && (
                        <div>
                          <FieldLabel htmlFor="draft-subject">Email Subject</FieldLabel>
                          <Input
                            id="draft-subject"
                            type="text"
                            value={editableSubject}
                            onChange={(e) => setEditableSubject(e.target.value)}
                          />
                        </div>
                      )}

                      <div>
                        <FieldLabel htmlFor="draft-body">Message Body (Editable)</FieldLabel>
                        <Textarea
                          id="draft-body"
                          rows={7}
                          value={editableMessage}
                          onChange={(e) => setEditableMessage(e.target.value)}
                        />
                      </div>

                      {followUpResult.groundedNotes.length > 0 && (
                        <div className="rounded-lg border border-border-subtle bg-bg-surface/70 p-3">
                          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                            <DatabaseIcon weight="duotone" className="size-3.5 text-accent-400" />
                            Verified CRM Facts Referenced
                          </div>
                          <ul className="mt-1.5 list-inside list-disc space-y-0.5 text-xs text-text-secondary">
                            {followUpResult.groundedNotes.map((note, idx) => (
                              <li key={idx}>{note}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {sendError && (
                        <div className="rounded-lg border border-status-error/30 bg-status-error/10 p-3 text-xs text-status-error space-y-2">
                          <p>{sendError}</p>
                          <div className="flex flex-wrap gap-2">
                            {lastSendResult?.status === 'failed' && lastSendResult.interactionId && (
                              <Button
                                type="button"
                                size="xs"
                                variant="secondary"
                                disabled={isSendingMessage}
                                onClick={() => executeApprovedSend(lastSendResult.interactionId)}
                              >
                                <ArrowsClockwise className="size-3.5" />
                                Retry Send
                              </Button>
                            )}
                            {whatsappFallbackUrl && (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={isSendingMessage}
                                onClick={handleOpenWhatsAppWebFallback}
                              >
                                <ArrowSquareOut className="size-3.5" />
                                Open WhatsApp Web (Manual Fallback)
                              </Button>
                            )}
                          </div>
                        </div>
                      )}

                      {lastSendResult?.status === 'sent' && (
                        <div className="rounded-lg border border-status-success/30 bg-status-success/10 p-3 text-xs text-status-success">
                          Sent via {followUpResult.channel}. Provider Message ID:{' '}
                          <span className="font-mono">{lastSendResult.providerMessageId}</span>
                        </div>
                      )}

                      {lastSendResult?.status === 'opened_fallback' && (
                        <div className="rounded-lg border border-status-warning/30 bg-status-warning/10 p-3 text-xs text-status-warning">
                          Opened in WhatsApp Web for manual sending. Cloud delivery was not performed.
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={handleGenerateFollowUp}
                          disabled={followUpLoading || isSendingMessage}
                        >
                          <ArrowsClockwise weight="bold" className="size-3.5" />
                          Regenerate
                        </Button>
                        <Button type="button" variant="outline" onClick={handleCopyMessage}>
                          {copiedState === 'copied' ? (
                            <>
                              <Check weight="bold" className="size-3.5" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy weight="bold" className="size-3.5" />
                              Copy
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          disabled={
                            isSendingMessage ||
                            !editableMessage.trim() ||
                            !recipientInput.trim() ||
                            lastSendResult?.status === 'sent'
                          }
                          onClick={() => setSendApprovalOpen(true)}
                        >
                          <PaperPlaneTilt weight="bold" className="size-3.5" />
                          {lastSendResult?.status === 'sent'
                            ? 'Approved & Sent'
                            : `Approve & Send ${followUpResult.channel}`}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </FadeIn>
              )}
            </TabsContent>

            {/* ── TAB 3: INTERACTION TIMELINE ───────────────────────────────── */}
            <TabsContent value="timeline" className="space-y-5">
              {!interactionsAvailable && (
                <div className="rounded-xl border border-status-warning/35 bg-status-warning/10 p-4 text-xs text-status-warning">
                  <strong>Database Migration Pending:</strong> The{' '}
                  <code className="font-mono">artist_interactions</code> table is not applied yet.
                  Run{' '}
                  <code className="font-mono">
                    supabase/migrations/20261208120000_create_artist_interactions.sql
                  </code>{' '}
                  to persist interaction history.
                </div>
              )}

              {isStaff && (
                <Card>
                  <CardContent className="p-5">
                    <form onSubmit={handleCreateInteraction} className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-text-primary">
                          Log New Interaction
                        </h3>
                        <span className="text-[11px] text-text-muted">
                          Feeds directly into AI Insights
                        </span>
                      </div>

                      {interactionError && (
                        <div className="rounded-lg border border-status-error/30 bg-status-error/10 p-3 text-xs text-status-error">
                          {interactionError}
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                        <div>
                          <FieldLabel htmlFor="interaction-type">Interaction Type</FieldLabel>
                          <FormSelect
                            id="interaction-type"
                            value={interactionType}
                            onChange={(e) => setInteractionType(e.target.value as InteractionType)}
                          >
                            <option value="call">Phone Call</option>
                            <option value="meeting">Studio Meeting</option>
                            <option value="whatsapp">WhatsApp Message</option>
                            <option value="email">Email</option>
                            <option value="note">General Note</option>
                          </FormSelect>
                        </div>

                        <div>
                          <FieldLabel htmlFor="interaction-followup-date">
                            Follow-up Date (Optional)
                          </FieldLabel>
                          <Input
                            id="interaction-followup-date"
                            type="date"
                            value={followUpDate}
                            onChange={(e) => setFollowUpDate(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <FieldLabel htmlFor="interaction-notes" required>
                          Interaction Summary / Notes
                        </FieldLabel>
                        <Textarea
                          id="interaction-notes"
                          rows={3}
                          required
                          value={interactionNotes}
                          onChange={(e) => setInteractionNotes(e.target.value)}
                          placeholder="Record discussion summary, requirements, or next steps..."
                        />
                      </div>

                      <div className="flex justify-end">
                        <Button type="submit" disabled={isMutating || !interactionsAvailable}>
                          <Plus weight="bold" className="size-3.5" />
                          {isMutating ? 'Saving...' : 'Add to Timeline'}
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              )}

              {interactions.length === 0 ? (
                <EmptyState
                  title="No interactions logged yet"
                  description="Log calls, studio meetings, WhatsApp updates, or follow-up dates above."
                />
              ) : (
                <div className="space-y-3">
                  {interactions.map((item) => {
                    const meta = INTERACTION_TYPE_META[item.interaction_type]
                    const canDelete =
                      isOwnerOrAdmin ||
                      (Boolean(currentUserId) && item.created_by === currentUserId)
                    const isEditing = editingInteractionId === item.id

                    return (
                      <Card key={item.id}>
                        <CardContent className="p-4 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant={meta.variant}>{meta.label}</Badge>
                              {item.delivery_status && (
                                <Badge
                                  variant={
                                    item.delivery_status === 'sent'
                                      ? 'success'
                                      : item.delivery_status === 'failed'
                                        ? 'destructive'
                                        : item.delivery_status === 'opened_fallback'
                                          ? 'warning'
                                          : 'default'
                                  }
                                  className="font-mono text-[10px]"
                                >
                                  {item.delivery_status === 'opened_fallback'
                                    ? 'WhatsApp Web Opened'
                                    : item.delivery_status}
                                </Badge>
                              )}
                              {item.follow_up_date && (
                                <Badge variant="gold" className="font-mono">
                                  Follow-up: {item.follow_up_date}
                                </Badge>
                              )}
                            </div>
                            <span className="font-mono text-[11px] text-text-muted">
                              {formatTimestamp(item.created_at)}
                            </span>
                          </div>

                          {isEditing ? (
                            <div className="space-y-3 pt-1">
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <FormSelect
                                  value={editType}
                                  onChange={(e) => setEditType(e.target.value as InteractionType)}
                                  className="h-8 text-xs"
                                >
                                  <option value="call">Phone Call</option>
                                  <option value="meeting">Studio Meeting</option>
                                  <option value="whatsapp">WhatsApp</option>
                                  <option value="email">Email</option>
                                  <option value="note">Note</option>
                                </FormSelect>
                                <Input
                                  type="date"
                                  value={editFollowUpDate}
                                  onChange={(e) => setEditFollowUpDate(e.target.value)}
                                  className="h-8 text-xs"
                                />
                              </div>
                              <Textarea
                                rows={3}
                                value={editNotes}
                                onChange={(e) => setEditNotes(e.target.value)}
                                className="text-xs"
                              />
                              <div className="flex justify-end gap-2">
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="secondary"
                                  onClick={() => setEditingInteractionId(null)}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  type="button"
                                  size="xs"
                                  onClick={() => handleUpdateInteraction(item.id)}
                                  disabled={isMutating}
                                >
                                  Save
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <p className="text-xs leading-relaxed whitespace-pre-wrap text-text-primary">
                                {item.notes}
                              </p>
                              {isStaff && (
                                <div className="flex justify-end gap-2 pt-1">
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="ghost"
                                    onClick={() => startEditingInteraction(item)}
                                  >
                                    Edit
                                  </Button>
                                  {canDelete && (
                                    <Button
                                      type="button"
                                      size="xs"
                                      variant="ghost"
                                      onClick={() => handleDeleteInteraction(item.id)}
                                      className="text-status-error hover:bg-status-error/10 hover:text-status-error"
                                    >
                                      Delete
                                    </Button>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </CardContent>
                      </Card>
                    )
                  })}
                </div>
              )}
            </TabsContent>

            {/* ── TAB 4: VERIFIED CRM RECORDS ───────────────────────────────── */}
            <TabsContent value="history" className="space-y-4">
              <Card>
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-text-tertiary">
                      Session Bookings ({bookings.length})
                    </h4>
                    <Badge variant="default">Verified DB</Badge>
                  </div>
                  {bookings.length === 0 ? (
                    <p className="text-xs text-text-secondary">
                      No bookings recorded for this artist.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {bookings.map((b) => (
                        <div
                          key={b.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-surface/60 px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-mono font-medium text-text-primary">
                              {formatTimestamp(b.start_time)}
                            </span>
                            {b.rooms?.name && (
                              <span className="ml-2 text-text-secondary">· {b.rooms.name}</span>
                            )}
                            {b.notes && (
                              <p className="mt-0.5 text-[11px] text-text-muted">{b.notes}</p>
                            )}
                          </div>
                          <StatusBadge status={b.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4 space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-text-tertiary">
                    Production Projects ({projects.length})
                  </h4>
                  {projects.length === 0 ? (
                    <p className="text-xs text-text-secondary">
                      No projects recorded for this artist.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {projects.map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-surface/60 px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-medium text-text-primary">{p.title}</span>
                            {p.type && (
                              <span className="ml-2 text-text-secondary">({p.type})</span>
                            )}
                            <p className="mt-0.5 font-mono text-[11px] text-text-muted">
                              Progress: {p.progress ?? 0}% · Tracks: {p.tracks ?? 1}
                              {p.deadline ? ` · Deadline: ${p.deadline.slice(0, 10)}` : ''}
                            </p>
                          </div>
                          <StatusBadge status={p.status || 'in-progress'} />
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4 space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-text-tertiary">
                    Billing &amp; Invoices
                  </h4>
                  {!canViewInvoices ? (
                    <p className="text-xs text-text-secondary">
                      Invoice details are restricted to Studio Owners and Admins.
                    </p>
                  ) : invoices.length === 0 ? (
                    <p className="text-xs text-text-secondary">
                      No invoices issued for this artist.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {invoices.map((inv) => (
                        <div
                          key={inv.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-surface/60 px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-mono font-semibold text-text-primary tabular-nums">
                              ₹{Number(inv.amount).toLocaleString('en-IN')}
                            </span>
                            {inv.due_date && (
                              <span className="ml-2 font-mono text-[11px] text-text-muted">
                                Due {inv.due_date.slice(0, 10)}
                              </span>
                            )}
                          </div>
                          <StatusBadge status={inv.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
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

        <ConfirmDialog
          open={sendApprovalOpen}
          onOpenChange={setSendApprovalOpen}
          title={`Approve & send ${followUpResult?.channel || ''} message?`}
          description={`Confirm sending to ${recipientInput.trim()}. Messages are never sent automatically without staff approval.`}
          confirmLabel="Approve & Send"
          variant="default"
          isPending={isSendingMessage}
          onConfirm={() => executeApprovedSend()}
        />
      </SheetContent>
    </Sheet>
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
    <Card>
      <CardContent className="p-4 space-y-2.5">
        <h4 className={`text-[11px] font-semibold uppercase tracking-wider ${accentClass}`}>
          {title}
        </h4>
        {items.length === 0 ? (
          <p className="text-xs italic text-text-secondary">{emptyText}</p>
        ) : (
          <ul className="space-y-1.5 text-xs leading-relaxed text-text-primary">
            {items.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className={`mt-1.5 size-1.5 shrink-0 rounded-full bg-current ${accentClass}`} />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
