'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  ArrowLeft,
  CalendarBlank,
  Clock,
  DownloadSimple,
  MusicNotes,
  Play,
  Plus,
  Printer,
  Receipt,
  SignOut,
  SpinnerGap,
  X,
  XCircle,
} from '@phosphor-icons/react'
import { formatFileSize } from '@/lib/audio/analysis'
import { getDeliverableSignedUrlAction } from '@/app/projects/actions'
import { getAudioAnalysisSignedUrlAction } from '@/app/audio-analysis/actions'
import { EmptyState } from '@/components/shared/empty-state'
import { KPICard } from '@/components/shared/kpi-card'
import { StaggerItem, StaggerList } from '@/components/shared/motion'
import { StatusBadge } from '@/components/shared/status-badge'
import { StudioLogo } from '@/components/shared/studio-logo'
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
import { Input, Textarea } from '@/components/ui/input'
import { FieldLabel, FormSelect } from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { CustomerAccessState } from '@/lib/auth/workspace-routing'
import type { Database } from '@/lib/supabase/database.types'
import { signOut } from '@/app/login/actions'
import {
  cancelCustomerBookingAction,
  requestSessionAction,
  type CustomerActionState,
} from './actions'
import { computeInvoiceBalance } from '@/lib/billing/invoice-state'
import { DEFAULT_STUDIO_TIMEZONE, formatUtcIsoInStudioZone } from '@/lib/bookings/schedule'

type BookingRow = Database['public']['Tables']['bookings']['Row']
type ProjectRow = Database['public']['Tables']['projects']['Row']
type InvoiceRow = Database['public']['Tables']['invoices']['Row']
type PaymentRow = Database['public']['Tables']['payments']['Row']
type RoomRow = Database['public']['Tables']['rooms']['Row']
type ArtistRow = Database['public']['Tables']['artists']['Row']
type AccessRequestRow = Database['public']['Tables']['studio_access_requests']['Row']
type DeliverableRow = Database['public']['Tables']['project_deliverables']['Row']
type AudioAnalysisRow = Database['public']['Tables']['audio_analyses']['Row']

interface BookingWithRoom extends BookingRow {
  rooms?: { name: string; hourly_rate: number | null } | null
}

interface CustomerClientViewProps {
  artist: ArtistRow | null
  accessState?: CustomerAccessState
  accessRequest?: AccessRequestRow | null
  bookings: BookingWithRoom[]
  projects: ProjectRow[]
  invoices: InvoiceRow[]
  payments?: PaymentRow[]
  rooms: RoomRow[]
  deliverables?: DeliverableRow[]
  audioAnalyses?: AudioAnalysisRow[]
  studioName: string
  studioTimezone?: string
  razorpayConfigured?: boolean
  userEmail: string
  isStaff: boolean
}

export default function CustomerClientView({
  artist,
  accessState = 'approved',
  accessRequest,
  bookings,
  projects,
  invoices,
  payments = [],
  rooms,
  deliverables = [],
  audioAnalyses = [],
  studioName,
  studioTimezone = DEFAULT_STUDIO_TIMEZONE,
  razorpayConfigured = false,
  userEmail,
  isStaff,
}: CustomerClientViewProps) {
  const [activeTab, setActiveTab] = useState<'sessions' | 'projects' | 'invoices'>('sessions')
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false)
  const [receiptInvoice, setReceiptInvoice] = useState<InvoiceRow | null>(null)
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null)
  const [formState, setFormState] = useState<CustomerActionState>({})
  const [loadingFileId, setLoadingFileId] = useState<string | null>(null)
  const [previewAudio, setPreviewAudio] = useState<{
    id: string
    name: string
    url: string
  } | null>(null)
  const [defaultSessionDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    return d.toISOString().split('T')[0]
  })
  const [nowMs] = useState(() => Date.now())
  const [isPending, startTransition] = useTransition()

  // Client access verification gate
  if (accessState !== 'approved') {
    return (
      <div className="min-h-screen bg-bg-primary pb-16 text-text-primary">
        <header className="sticky top-0 z-30 border-b border-border-subtle bg-bg-secondary/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
            <div className="flex items-center gap-3">
              <StudioLogo size="sm" />
              <div>
                <p className="text-sm font-semibold text-text-primary">{studioName}</p>
                <p className="text-[11px] text-text-tertiary">Client Portal Verification</p>
              </div>
            </div>

            <form action={signOut}>
              <Button type="submit" variant="outline" size="sm">
                <SignOut className="size-3.5" />
                Sign Out
              </Button>
            </form>
          </div>
        </header>

        <main className="mx-auto max-w-2xl px-4 pt-12 sm:px-6 sm:pt-16">
          {accessState === 'pending' ? (
            <Card className="border-accent-500/30 text-center">
              <CardContent className="space-y-6 p-8">
                <div className="mx-auto flex size-14 items-center justify-center rounded-xl border border-accent-500/30 bg-accent-500/10 text-accent-400">
                  <Clock weight="duotone" className="size-7" />
                </div>

                <div>
                  <Badge variant="warning" className="uppercase tracking-wider">
                    Registration Under Review
                  </Badge>
                  <h1 className="mt-3 text-xl font-bold text-text-primary">
                    Account Pending Studio Approval
                  </h1>
                  <p className="mx-auto mt-2 max-w-md text-sm text-text-secondary">
                    Thank you for registering with {studioName}. Studio management verifies artist
                    accounts before granting access to private stems and schedules.
                  </p>
                </div>

                <div className="space-y-2 rounded-xl border border-border-subtle bg-bg-surface/60 p-4 text-left text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-text-muted">Account Email</span>
                    <span className="font-mono text-text-primary">{userEmail}</span>
                  </div>
                  {accessRequest?.requested_artist_name && (
                    <div className="flex justify-between gap-2">
                      <span className="text-text-muted">Artist / Band</span>
                      <span className="font-semibold text-text-primary">
                        {accessRequest.requested_artist_name}
                      </span>
                    </div>
                  )}
                  {accessRequest?.genre && (
                    <div className="flex justify-between gap-2">
                      <span className="text-text-muted">Genre</span>
                      <span className="text-text-secondary">{accessRequest.genre}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span className="text-text-muted">Submitted At</span>
                    <span className="font-mono text-text-secondary">
                      {accessRequest?.created_at
                        ? new Date(accessRequest.created_at).toLocaleString('en-IN')
                        : 'Recently'}
                    </span>
                  </div>
                </div>

                <Button type="button" onClick={() => window.location.reload()}>
                  Refresh Approval Status
                </Button>
              </CardContent>
            </Card>
          ) : accessState === 'revoked' ? (
            <Card className="border-status-warning/30 text-center">
              <CardContent className="space-y-5 p-8">
                <div className="mx-auto flex size-14 items-center justify-center rounded-xl border border-status-warning/30 bg-status-warning/10 text-status-warning">
                  <XCircle weight="duotone" className="size-7" />
                </div>
                <div>
                  <Badge variant="warning" className="uppercase tracking-wider">
                    Access Revoked
                  </Badge>
                  <h1 className="mt-3 text-xl font-bold text-text-primary">
                    Portal Access Has Been Revoked
                  </h1>
                  <p className="mx-auto mt-2 max-w-md text-sm text-text-secondary">
                    Your artist portal link for {studioName} has been unlinked or revoked by studio
                    management. Please contact the studio team to restore access.
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : accessState === 'rejected' ? (
            <Card className="border-status-error/30 text-center">
              <CardContent className="space-y-5 p-8">
                <div className="mx-auto flex size-14 items-center justify-center rounded-xl border border-status-error/30 bg-status-error/10 text-status-error">
                  <XCircle weight="duotone" className="size-7" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-text-primary">Access Request Declined</h1>
                  <p className="mx-auto mt-2 max-w-md text-sm text-text-secondary">
                    Your access request for {studioName} was not approved. Please contact studio
                    management directly if you believe this was in error.
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="text-center">
              <CardContent className="space-y-5 p-8">
                <h1 className="text-xl font-bold text-text-primary">No Active Access Request</h1>
                <p className="mx-auto max-w-md text-sm text-text-secondary">
                  No verified artist profile or pending registration was found for your account.
                </p>
                <Link
                  href="/register"
                  className="inline-flex h-9 items-center justify-center rounded-lg bg-accent-600 px-4 text-xs font-semibold text-bg-primary transition-colors hover:bg-accent-300"
                >
                  Go to Registration
                </Link>
              </CardContent>
            </Card>
          )}
        </main>
      </div>
    )
  }

  const upcomingSessionsCount = bookings.filter(
    (b) => b.status === 'confirmed' || b.status === 'pending'
  ).length
  const activeProjectsCount = projects.filter((p) => p.status !== 'delivered').length
  const totalDueInr = invoices
    .filter((inv) => inv.status === 'unpaid' || inv.status === 'partially_paid')
    .reduce(
      (acc, inv) =>
        acc +
        computeInvoiceBalance(Number(inv.amount), Number(inv.amount_paid || 0)).remaining,
      0
    )

  const handleRequestSubmit = (formData: FormData) => {
    startTransition(async () => {
      const res = await requestSessionAction({}, formData)
      if (res.error) {
        setFormState(res)
        toast.error(res.error)
      } else {
        setIsRequestModalOpen(false)
        setFormState({})
        toast.success('Session request submitted for studio confirmation')
      }
    })
  }

  const handleCancelBooking = (bookingId: string) => {
    startTransition(async () => {
      const res = await cancelCustomerBookingAction(bookingId)
      if (res.error) {
        toast.error(res.error)
      } else {
        toast.success('Booking request cancelled')
      }
    })
  }

  const handlePayOnline = async (inv: InvoiceRow) => {
    setPayingInvoiceId(inv.id)
    try {
      const orderRes = await fetch('/api/payments/razorpay/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoiceId: inv.id }),
      })
      const orderData = (await orderRes.json()) as {
        error?: string
        orderId?: string
        amountPaise?: number
        amountInr?: number
        currency?: string
        keyId?: string
      }

      if (!orderRes.ok || !orderData.orderId || !orderData.keyId) {
        toast.error(orderData.error || 'Unable to initialize Razorpay order.')
        return
      }

      const loadRazorpay = (): Promise<boolean> =>
        new Promise((resolve) => {
          const w = window as unknown as { Razorpay?: unknown }
          if (w.Razorpay) {
            resolve(true)
            return
          }
          const script = document.createElement('script')
          script.src = 'https://checkout.razorpay.com/v1/checkout.js'
          script.onload = () => resolve(true)
          script.onerror = () => resolve(false)
          document.body.appendChild(script)
        })

      const loaded = await loadRazorpay()
      const w = window as unknown as {
        Razorpay?: new (opts: Record<string, unknown>) => { open: () => void }
      }
      if (!loaded || !w.Razorpay) {
        toast.error('Unable to load Razorpay Checkout script.')
        return
      }

      const rz = new w.Razorpay({
        key: orderData.keyId,
        amount: orderData.amountPaise,
        currency: orderData.currency || 'INR',
        name: studioName,
        description: `Invoice INV-${inv.id.slice(0, 8).toUpperCase()}`,
        order_id: orderData.orderId,
        handler: async (response: {
          razorpay_order_id: string
          razorpay_payment_id: string
          razorpay_signature: string
        }) => {
          const verifyRes = await fetch('/api/payments/razorpay/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              invoiceId: inv.id,
              amount: orderData.amountInr,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            }),
          })
          const verifyData = (await verifyRes.json()) as { error?: string }
          if (!verifyRes.ok) {
            toast.error(verifyData.error || 'Payment verification failed.')
          } else {
            toast.success('Payment verified and recorded!')
            window.location.reload()
          }
        },
      })
      rz.open()
    } catch {
      toast.error('Failed to initiate online payment.')
    } finally {
      setPayingInvoiceId(null)
    }
  }

  return (
    <div className="min-h-screen bg-bg-primary pb-16 text-text-primary">
      {/* Client Portal Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-bg-secondary/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <StudioLogo size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold text-text-primary">
                  {studioName}
                </span>
                <Badge variant="gold" className="text-[10px]">
                  Artist Portal
                </Badge>
              </div>
              <p className="hidden text-[11px] text-text-tertiary sm:block">
                Client Self-Service & Session Tracking
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {isStaff && (
              <Link
                href="/"
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent-400 hover:text-accent-300"
              >
                <ArrowLeft className="size-3.5" />
                Studio Console
              </Link>
            )}
            <form action={signOut}>
              <Button type="submit" variant="outline" size="sm">
                <SignOut className="size-3.5" />
                Sign Out
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 pt-8 sm:px-6">
        {/* Welcome Banner */}
        <Card>
          <CardContent className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-accent-400">
                Welcome Back
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-text-primary">
                {artist?.name || userEmail.split('@')[0]}
              </h1>
              <p className="mt-1 text-xs text-text-secondary">
                {artist?.genre ? `${artist.genre} · ` : ''}Registered Artist with {studioName}
              </p>
            </div>

            <Button
              type="button"
              onClick={() => {
                setFormState({})
                setIsRequestModalOpen(true)
              }}
            >
              <Plus weight="bold" className="size-4" />
              Request Studio Session
            </Button>
          </CardContent>
        </Card>

        {/* Client Portal KPIs */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <KPICard
            label="Scheduled Sessions"
            value={upcomingSessionsCount}
            iconName="calendar"
            accent="gold"
            subtitle="Confirmed or awaiting studio confirmation"
          />
          <KPICard
            label="Active Projects"
            value={activeProjectsCount}
            iconName="projects"
            subtitle="Tracking, mixing, or mastering stages"
          />
          <KPICard
            label="Pending Balance"
            value={totalDueInr}
            prefix="₹"
            iconName="currency"
            accent={totalDueInr > 0 ? 'magenta' : 'success'}
            subtitle={totalDueInr === 0 ? 'All invoices settled' : 'Unpaid studio statements'}
          />
        </div>

        {/* Client Workspace Tabs */}
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as 'sessions' | 'projects' | 'invoices')}
        >
          <TabsList>
            <TabsTrigger value="sessions" className="gap-1.5">
              <CalendarBlank className="size-3.5" />
              My Sessions ({bookings.length})
            </TabsTrigger>
            <TabsTrigger value="projects" className="gap-1.5">
              <MusicNotes className="size-3.5" />
              My Projects ({projects.length})
            </TabsTrigger>
            <TabsTrigger value="invoices" className="gap-1.5">
              <Receipt className="size-3.5" />
              My Invoices ({invoices.length})
            </TabsTrigger>
          </TabsList>

          {/* Sessions Tab */}
          <TabsContent value="sessions" className="mt-4">
            {bookings.length === 0 ? (
              <EmptyState
                icon={<CalendarBlank weight="duotone" className="size-6 text-accent-400" />}
                title="No studio sessions booked yet"
                description="Ready to record? Request a studio session in one of our acoustic spaces."
                action={
                  <Button type="button" onClick={() => setIsRequestModalOpen(true)}>
                    <Plus weight="bold" className="size-4" />
                    Request First Session
                  </Button>
                }
              />
            ) : (
              <StaggerList className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {bookings.map((booking) => {
                  const start = new Date(booking.start_time)
                  const end = new Date(booking.end_time)
                  const durationHours = Math.max(
                    0.5,
                    Math.round(((end.getTime() - start.getTime()) / (1000 * 60 * 60)) * 10) / 10
                  )

                  return (
                    <StaggerItem key={booking.id}>
                      <Card className="flex h-full flex-col justify-between">
                        <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h3 className="truncate text-sm font-semibold text-text-primary">
                                  {booking.rooms?.name || 'Studio Room'}
                                </h3>
                                <p className="mt-0.5 text-xs text-text-muted">
                                  {start.toLocaleDateString('en-IN', {
                                    weekday: 'short',
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                  })}
                                </p>
                              </div>
                              <StatusBadge status={booking.status} />
                            </div>

                            <div className="mt-4 space-y-2 text-xs text-text-secondary">
                              <p className="flex items-center gap-1.5 font-mono">
                                <Clock className="size-3.5 text-text-tertiary" />
                                {formatUtcIsoInStudioZone(booking.start_time, studioTimezone).time} —{' '}
                                {formatUtcIsoInStudioZone(booking.end_time, studioTimezone).time} (
                                {durationHours}h)
                              </p>
                              {booking.notes && (
                                <p className="rounded-lg border border-border-subtle bg-bg-surface p-2.5 text-[11px] text-text-muted">
                                  {booking.notes}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between border-t border-border-subtle pt-3 text-xs">
                            <span className="text-text-muted">
                              {booking.rooms?.hourly_rate
                                ? `Est. ₹${Math.round(
                                    booking.rooms.hourly_rate * durationHours
                                  ).toLocaleString('en-IN')}`
                                : 'Upon review'}
                            </span>
                            {(booking.status === 'pending' || booking.status === 'confirmed') &&
                              new Date(booking.start_time).getTime() > nowMs && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="xs"
                                  disabled={isPending}
                                  onClick={() => handleCancelBooking(booking.id)}
                                  className="text-status-warning hover:bg-status-warning/10"
                                >
                                  <X className="size-3" />
                                  Cancel
                                </Button>
                              )}
                          </div>
                        </CardContent>
                      </Card>
                    </StaggerItem>
                  )
                })}
              </StaggerList>
            )}
          </TabsContent>

          {/* Projects Tab */}
          <TabsContent value="projects" className="mt-4">
            {projects.length === 0 ? (
              <EmptyState
                icon={<MusicNotes weight="duotone" className="size-6 text-accent-400" />}
                title="No active projects"
                description="Your producer or mixing engineer will link deliverables and production milestones here."
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {projects.map((project) => (
                  <Card key={project.id}>
                    <CardContent className="p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-semibold text-text-primary">
                            {project.title}
                          </h3>
                          <p className="mt-0.5 text-xs capitalize text-text-muted">
                            {project.type || 'Album / EP'} · {project.tracks || 1} tracks
                          </p>
                        </div>
                        <StatusBadge status={project.status || 'in-progress'} />
                      </div>

                      <div className="mt-5 space-y-1.5">
                        <div className="flex justify-between text-xs">
                          <span className="text-text-secondary">Production Progress</span>
                          <span className="font-mono font-semibold tabular-nums text-text-primary">
                            {project.progress ?? 0}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-elevated">
                          <div
                            className="h-full rounded-full bg-accent-400 transition-all duration-500"
                            style={{ width: `${project.progress ?? 0}%` }}
                          />
                        </div>
                      </div>

                      {project.deadline && (
                        <p className="mt-4 font-mono text-xs text-text-muted">
                          Target Release:{' '}
                          {new Date(project.deadline).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </p>
                      )}

                      <div className="mt-4 space-y-2.5 border-t border-border-subtle pt-3">
                        <span className="block text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                          Project Deliverables
                        </span>

                        {(() => {
                          const projectDeliverables = deliverables.filter(
                            (d) => d.project_id === project.id
                          )
                          const projectAnalyses = audioAnalyses.filter(
                            (a) => a.project_id === project.id && a.storage_path
                          )

                          if (projectDeliverables.length === 0 && projectAnalyses.length === 0) {
                            return (
                              <p className="text-xs text-text-muted">
                                No deliverables uploaded for this project yet.
                              </p>
                            )
                          }

                          return (
                            <div className="space-y-2">
                              {projectDeliverables.map((del) => {
                                const isAudio = del.mime_type.startsWith('audio/')
                                return (
                                  <div
                                    key={del.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-surface/60 px-3 py-2"
                                  >
                                    <div className="min-w-0">
                                      <p className="truncate text-xs font-medium text-text-primary">
                                        {del.file_name}
                                      </p>
                                      <p className="font-mono text-[10px] text-text-muted">
                                        {del.deliverable_type} · {formatFileSize(del.file_size_bytes)}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      {isAudio && (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="xs"
                                          disabled={loadingFileId === del.id}
                                          onClick={async () => {
                                            setLoadingFileId(del.id)
                                            try {
                                              const res = await getDeliverableSignedUrlAction(
                                                del.storage_path
                                              )
                                              if (res.error || !res.signedUrl) {
                                                toast.error(res.error || 'Unable to load preview.')
                                                return
                                              }
                                              setPreviewAudio({
                                                id: del.id,
                                                name: del.file_name,
                                                url: res.signedUrl,
                                              })
                                            } finally {
                                              setLoadingFileId(null)
                                            }
                                          }}
                                        >
                                          <Play className="size-3.5" />
                                          Play
                                        </Button>
                                      )}
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="xs"
                                        disabled={loadingFileId === del.id}
                                        onClick={async () => {
                                          setLoadingFileId(del.id)
                                          try {
                                            const res = await getDeliverableSignedUrlAction(
                                              del.storage_path
                                            )
                                            if (res.error || !res.signedUrl) {
                                              toast.error(res.error || 'Download failed.')
                                              return
                                            }
                                            const a = document.createElement('a')
                                            a.href = res.signedUrl
                                            a.download = del.file_name
                                            a.rel = 'noopener noreferrer'
                                            document.body.appendChild(a)
                                            a.click()
                                            document.body.removeChild(a)
                                          } finally {
                                            setLoadingFileId(null)
                                          }
                                        }}
                                      >
                                        {loadingFileId === del.id ? (
                                          <SpinnerGap className="size-3.5 animate-spin" />
                                        ) : (
                                          <DownloadSimple className="size-3.5" />
                                        )}
                                        Download
                                      </Button>
                                    </div>
                                  </div>
                                )
                              })}

                              {projectAnalyses.map((aa) => (
                                <div
                                  key={aa.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-surface/40 px-3 py-2"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-medium text-text-primary">
                                      {aa.file_name}
                                    </p>
                                    <p className="font-mono text-[10px] text-text-muted">
                                      DSP Reference · Peak {Number(aa.sample_peak_dbfs).toFixed(2)} dBFS
                                    </p>
                                  </div>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    disabled={loadingFileId === aa.id}
                                    onClick={async () => {
                                      setLoadingFileId(aa.id)
                                      try {
                                        const res = await getAudioAnalysisSignedUrlAction(aa.id)
                                        if (res.error || !res.signedUrl) {
                                          toast.error(res.error || 'Unable to load audio.')
                                          return
                                        }
                                        setPreviewAudio({
                                          id: aa.id,
                                          name: aa.file_name,
                                          url: res.signedUrl,
                                        })
                                      } finally {
                                        setLoadingFileId(null)
                                      }
                                    }}
                                  >
                                    <Play className="size-3.5" />
                                    Listen
                                  </Button>
                                </div>
                              ))}
                            </div>
                          )
                        })()}

                        {previewAudio && (
                          <div className="mt-2 rounded-lg border border-accent-500/30 bg-bg-surface p-2.5">
                            <p className="mb-1 truncate font-mono text-[11px] text-accent-400">
                              Playing: {previewAudio.name}
                            </p>
                            <audio controls src={previewAudio.url} className="h-9 w-full" />
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* Invoices Tab */}
          <TabsContent value="invoices" className="mt-4">
            {invoices.length === 0 ? (
              <EmptyState
                icon={<Receipt weight="duotone" className="size-6 text-accent-400" />}
                title="No billing statements"
                description="All studio session invoices and payment receipts will appear here."
              />
            ) : (
              <Card className="overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice #</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead className="text-right">Amount (INR)</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invoices.map((inv) => {
                      const bal = computeInvoiceBalance(
                        Number(inv.amount),
                        Number(inv.amount_paid || 0)
                      )
                      const invPayments = payments.filter((p) => p.invoice_id === inv.id)
                      const canPay =
                        razorpayConfigured &&
                        (inv.status === 'unpaid' || inv.status === 'partially_paid')
                      return (
                        <TableRow key={inv.id}>
                          <TableCell className="font-mono font-medium text-text-primary">
                            INV-{inv.id.substring(0, 8).toUpperCase()}
                          </TableCell>
                          <TableCell className="font-mono text-xs text-text-secondary">
                            {inv.due_date
                              ? new Date(inv.due_date).toLocaleDateString('en-IN')
                              : 'On Receipt'}
                          </TableCell>
                          <TableCell className="text-right font-mono font-semibold tabular-nums text-accent-400">
                            <div>₹{Number(inv.amount).toLocaleString('en-IN')}</div>
                            {inv.status === 'partially_paid' && (
                              <div className="text-[10px] font-normal text-text-muted">
                                Due: ₹{bal.remaining.toLocaleString('en-IN')}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={inv.status || 'unpaid'} />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {canPay && (
                                <Button
                                  type="button"
                                  size="xs"
                                  disabled={payingInvoiceId === inv.id}
                                  onClick={() => handlePayOnline(inv)}
                                >
                                  {payingInvoiceId === inv.id ? 'Starting...' : 'Pay Online'}
                                </Button>
                              )}
                              {(invPayments.length > 0 ||
                                inv.status === 'paid' ||
                                inv.status === 'partially_paid' ||
                                inv.status === 'refunded') && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => setReceiptInvoice(inv)}
                                >
                                  <Receipt className="size-3.5" />
                                  Receipt
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </main>

      {/* Customer Payment Receipt Modal */}
      <Dialog
        open={receiptInvoice !== null}
        onOpenChange={(open) => {
          if (!open) setReceiptInvoice(null)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Payment Receipt</DialogTitle>
            <DialogDescription>
              {studioName} · INV-{receiptInvoice?.id.slice(0, 8).toUpperCase()}
            </DialogDescription>
          </DialogHeader>
          {receiptInvoice && (
            <div className="mt-3 space-y-4 text-xs">
              <div className="rounded-xl border border-border-default bg-bg-surface p-4 space-y-2">
                <div className="flex justify-between">
                  <span className="text-text-muted">Invoice Total</span>
                  <span className="font-mono font-semibold text-text-primary">
                    ₹{Number(receiptInvoice.amount).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Collected</span>
                  <span className="font-mono font-semibold text-status-success">
                    ₹
                    {computeInvoiceBalance(
                      Number(receiptInvoice.amount),
                      Number(receiptInvoice.amount_paid || 0)
                    ).paid.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Status</span>
                  <StatusBadge status={receiptInvoice.status} />
                </div>
              </div>
              <div className="space-y-1.5">
                {payments
                  .filter((p) => p.invoice_id === receiptInvoice.id)
                  .map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-lg border border-border-subtle p-2.5"
                    >
                      <div>
                        <p className="font-medium uppercase text-text-primary">
                          {p.method.replace('_', ' ')}
                        </p>
                        <p className="font-mono text-[10px] text-text-muted">
                          {new Date(p.paid_at).toLocaleString('en-IN')}
                          {p.reference ? ` · ${p.reference}` : ''}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-status-success">
                        ₹{Number(p.amount).toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setReceiptInvoice(null)}>
                  Close
                </Button>
                <Button type="button" onClick={() => window.print()}>
                  <Printer className="size-4" />
                  Print
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Request Studio Session Dialog */}
      <Dialog open={isRequestModalOpen} onOpenChange={setIsRequestModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Request Studio Session</DialogTitle>
            <DialogDescription>
              Submit a preferred studio room, date, and duration. Management confirms availability directly.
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
              handleRequestSubmit(new FormData(e.currentTarget))
            }}
            className="mt-4 space-y-4"
          >
            <div>
              <FieldLabel htmlFor="cust-room" required>
                Select Room
              </FieldLabel>
              <FormSelect id="cust-room" name="room_id" required defaultValue={rooms[0]?.id || ''}>
                <option value="" disabled>
                  Choose a recording space
                </option>
                {rooms.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.name} {room.hourly_rate ? `(₹${room.hourly_rate}/hr)` : ''}
                  </option>
                ))}
              </FormSelect>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="cust-date" required>
                  Date
                </FieldLabel>
                <Input
                  id="cust-date"
                  type="date"
                  name="date"
                  required
                  defaultValue={defaultSessionDate}
                />
              </div>

              <div>
                <FieldLabel htmlFor="cust-time" required>
                  Start Time
                </FieldLabel>
                <Input
                  id="cust-time"
                  type="time"
                  name="start_time"
                  required
                  defaultValue="14:00"
                />
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="cust-duration">Duration (Hours)</FieldLabel>
              <FormSelect id="cust-duration" name="duration" defaultValue="2">
                <option value="1">1 Hour</option>
                <option value="2">2 Hours</option>
                <option value="3">3 Hours</option>
                <option value="4">4 Hours (Half Day)</option>
                <option value="8">8 Hours (Full Day Lockout)</option>
              </FormSelect>
            </div>

            <div>
              <FieldLabel htmlFor="cust-notes">Session Goals & Technical Notes</FieldLabel>
              <Textarea
                id="cust-notes"
                name="notes"
                rows={3}
                placeholder="e.g. Lead vocal tracking, acoustic guitar overdubs, need Neumann U87 setup."
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsRequestModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Submitting...' : 'Submit Session Request'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
