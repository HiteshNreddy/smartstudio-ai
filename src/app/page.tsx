import Link from 'next/link'
import {
  CalendarCheck,
  ChartBar,
  CurrencyInr,
  FolderSimple,
  Plus,
  Sliders,
  UsersThree,
  Warning,
  Waveform,
} from '@phosphor-icons/react/dist/ssr'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { isSupabaseConfigured, requireStaffWorkspace } from '@/lib/supabase/auth'
import { PageHeader } from '@/components/shared/page-header'
import { KPICard } from '@/components/shared/kpi-card'
import { FadeIn, StaggerItem, StaggerList } from '@/components/shared/motion'
import { StatusBadge } from '@/components/shared/status-badge'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { Database } from '@/lib/supabase/database.types'

type BookingRow = Database['public']['Tables']['bookings']['Row']
type ProjectRow = Database['public']['Tables']['projects']['Row']
type RoomRow = Database['public']['Tables']['rooms']['Row']
type InvoiceRow = Database['public']['Tables']['invoices']['Row']

interface BookingWithJoins extends BookingRow {
  rooms?: { name: string } | null
  artists?: { name: string } | null
}

interface ProjectWithArtist extends ProjectRow {
  artists?: { name: string } | null
}

export const metadata = {
  title: 'Dashboard — SmartStudio AI',
  description: 'Studio operations overview, upcoming sessions, and active projects.',
}

export default async function DashboardPage() {
  const configured = isSupabaseConfigured()

  if (!configured) {
    return (
      <FadeIn className="space-y-6">
        <div className="rounded-xl border border-status-warning/35 bg-status-warning/10 p-6 text-status-warning">
          <div className="flex items-start gap-4">
            <Warning weight="duotone" className="size-6 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold tracking-tight">Supabase Environment Unconfigured</h2>
              <p className="mt-1 text-sm text-text-secondary leading-relaxed">
                Your <code className="font-mono text-accent-400">.env.local</code> contains placeholder values.
                To view live studio metrics, connect your local Supabase instance by setting{' '}
                <code className="font-mono text-accent-400">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
                <code className="font-mono text-accent-400">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
              </p>
              <div className="mt-4">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-lg bg-accent-600 px-4 py-2 text-xs font-semibold text-bg-primary transition-colors hover:bg-accent-300"
                >
                  Go to Authentication
                </Link>
              </div>
            </div>
          </div>
        </div>

        <StaggerList className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StaggerItem>
            <KPICard label="Total Bookings" value={0} subtitle="Awaiting database connection" iconName="calendar" />
          </StaggerItem>
          <StaggerItem>
            <KPICard label="Registered Artists" value={0} subtitle="Awaiting database connection" iconName="users" />
          </StaggerItem>
          <StaggerItem>
            <KPICard label="Active Projects" value={0} subtitle="Awaiting database connection" iconName="projects" />
          </StaggerItem>
          <StaggerItem>
            <KPICard label="Studio Rooms" value={0} subtitle="Awaiting database connection" iconName="rooms" />
          </StaggerItem>
        </StaggerList>
      </FadeIn>
    )
  }

  const { activeStudio } = await requireStaffWorkspace()

  const studioId = activeStudio.studio.id
  const canViewBilling = activeStudio.role === 'owner' || activeStudio.role === 'admin'
  const supabase = await createServerSupabaseClient()

  const [
    artistsRes,
    bookingsRes,
    projectsRes,
    roomsListRes,
    upcomingBookingsRes,
    activeProjectsRes,
    allBookingsRes,
    invoicesRes,
  ] = await Promise.all([
    supabase.from('artists').select('*', { count: 'exact', head: true }).eq('studio_id', studioId),
    supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('studio_id', studioId),
    supabase.from('projects').select('*', { count: 'exact', head: true }).eq('studio_id', studioId),
    supabase.from('rooms').select('id, name, hourly_rate').eq('studio_id', studioId).order('name'),
    supabase
      .from('bookings')
      .select('*, rooms(name), artists(name)')
      .eq('studio_id', studioId)
      .order('start_time', { ascending: false })
      .limit(5),
    supabase
      .from('projects')
      .select('*, artists(name)')
      .eq('studio_id', studioId)
      .neq('status', 'delivered')
      .order('updated_at', { ascending: false })
      .limit(4),
    supabase
      .from('bookings')
      .select('id, room_id, start_time, end_time, status')
      .eq('studio_id', studioId),
    canViewBilling
      ? supabase.from('invoices').select('id, amount, status').eq('studio_id', studioId)
      : Promise.resolve({ data: [], error: null }),
  ])

  const artistsCount = artistsRes.count ?? 0
  const bookingsCount = bookingsRes.count ?? 0
  const projectsCount = projectsRes.count ?? 0
  const rooms = (roomsListRes.data as Pick<RoomRow, 'id' | 'name' | 'hourly_rate'>[]) || []
  const roomsCount = rooms.length
  const upcomingBookings = (upcomingBookingsRes.data as unknown as BookingWithJoins[]) || []
  const activeProjects = (activeProjectsRes.data as unknown as ProjectWithArtist[]) || []
  const allBookings =
    (allBookingsRes.data as Pick<BookingRow, 'id' | 'room_id' | 'start_time' | 'end_time' | 'status'>[]) || []
  const invoices = (invoicesRes.data as Pick<InvoiceRow, 'id' | 'amount' | 'status'>[]) || []

  const confirmedCount = allBookings.filter((b) => b.status === 'confirmed').length
  const pendingCount = allBookings.filter((b) => b.status === 'pending').length

  const paidRevenue = invoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + Number(i.amount || 0), 0)
  const unpaidRevenue = invoices
    .filter((i) => i.status === 'unpaid')
    .reduce((sum, i) => sum + Number(i.amount || 0), 0)
  const paidInvoicesCount = invoices.filter((i) => i.status === 'paid').length
  const unpaidInvoicesCount = invoices.filter((i) => i.status === 'unpaid').length

  const roomUtilization = rooms.map((room) => {
    const roomBookings = allBookings.filter(
      (b) => b.room_id === room.id && b.status !== 'cancelled'
    )
    const hours = roomBookings.reduce((sum, b) => {
      const diff = new Date(b.end_time).getTime() - new Date(b.start_time).getTime()
      return sum + Math.max(0, diff / (1000 * 60 * 60))
    }, 0)
    return {
      id: room.id,
      name: room.name,
      hourlyRate: room.hourly_rate,
      sessions: roomBookings.length,
      hours,
    }
  })

  const maxRoomHours = Math.max(1, ...roomUtilization.map((r) => r.hours))

  return (
    <FadeIn className="space-y-6">
      <PageHeader
        title="Studio Console"
        badge={
          <Badge variant="gold" className="font-mono">
            {activeStudio.role}
          </Badge>
        }
        description={
          <>
            Live operations overview for{' '}
            <span className="font-medium text-text-primary">{activeStudio.studio.name}</span>
          </>
        }
        actions={
          <>
            <Link
              href="/bookings"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent-600 px-3.5 text-xs font-semibold text-bg-primary transition-colors hover:bg-accent-300"
            >
              <Plus weight="bold" className="size-3.5" />
              New Booking
            </Link>
            <Link
              href="/projects"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-default bg-bg-surface px-3.5 text-xs font-semibold text-text-secondary transition-colors hover:bg-bg-hover hover:text-text-primary"
            >
              <FolderSimple weight="bold" className="size-3.5" />
              New Project
            </Link>
            <Link
              href="/artists"
              className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-default bg-bg-surface px-3.5 text-xs font-semibold text-text-secondary transition-colors hover:bg-bg-hover hover:text-text-primary"
            >
              <UsersThree weight="bold" className="size-3.5" />
              CRM Workspace
            </Link>
          </>
        }
      />

      {/* Animated KPI Strip */}
      <StaggerList className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StaggerItem>
          <KPICard
            label="Total Bookings"
            value={bookingsCount}
            subtitle={`${confirmedCount} confirmed · ${pendingCount} pending`}
            href="/bookings"
            iconName="calendar"
          />
        </StaggerItem>
        <StaggerItem>
          <KPICard
            label="Registered Artists"
            value={artistsCount}
            subtitle="Active & prospective CRM clients"
            href="/artists"
            iconName="users"
            accent="gold"
          />
        </StaggerItem>
        <StaggerItem>
          <KPICard
            label="Active Projects"
            value={projectsCount}
            subtitle="Recording, mixing, mastering"
            href="/projects"
            iconName="projects"
          />
        </StaggerItem>
        <StaggerItem>
          <KPICard
            label="Studio Rooms"
            value={roomsCount}
            subtitle="Configured acoustic spaces"
            href="/rooms"
            iconName="rooms"
          />
        </StaggerItem>
      </StaggerList>

      {/* Primary Operational View: Upcoming Sessions + Active Production */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent &amp; Upcoming Sessions</CardTitle>
              <CardDescription>Latest studio bookings across all rooms</CardDescription>
            </div>
            <Link
              href="/bookings"
              className="text-xs font-medium text-accent-400 hover:text-accent-300 transition-colors"
            >
              View Schedule →
            </Link>
          </CardHeader>

          <CardContent className="space-y-2.5">
            {upcomingBookings.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border-default py-10 text-center">
                <CalendarCheck weight="duotone" className="size-8 text-text-muted mb-2.5" />
                <p className="text-sm font-medium text-text-primary">No bookings scheduled</p>
                <p className="mt-1 text-xs text-text-muted">
                  Schedule recording and mixing sessions to populate your room calendar.
                </p>
                <Link
                  href="/bookings"
                  className="mt-4 inline-flex h-8 items-center rounded-lg border border-border-default bg-bg-surface px-3 text-xs font-medium text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                >
                  Open Bookings Schedule
                </Link>
              </div>
            ) : (
              upcomingBookings.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg border border-border-subtle bg-bg-surface/40 px-4 py-3 transition-colors hover:border-border-default hover:bg-bg-hover"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-text-primary truncate">
                        {b.artists?.name || 'Unassigned Artist'}
                      </p>
                      <StatusBadge status={b.status} />
                    </div>
                    <p className="mt-1 font-mono text-xs text-text-muted tabular-nums">
                      <span className="font-sans text-text-secondary">
                        {b.rooms?.name || 'Studio Room'}
                      </span>{' '}
                      ·{' '}
                      {new Date(b.start_time).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}{' '}
                      –{' '}
                      {new Date(b.end_time).toLocaleTimeString(undefined, {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  {b.notes && (
                    <p className="text-xs text-text-secondary italic sm:max-w-[220px] truncate">
                      &quot;{b.notes}&quot;
                    </p>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Active Production</CardTitle>
              <CardDescription>Open albums, EPs, and mixes</CardDescription>
            </div>
            <Link
              href="/projects"
              className="text-xs font-medium text-accent-400 hover:text-accent-300 transition-colors"
            >
              All Projects →
            </Link>
          </CardHeader>

          <CardContent className="space-y-2.5">
            {activeProjects.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border-default py-10 text-center">
                <FolderSimple weight="duotone" className="size-8 text-text-muted mb-2.5" />
                <p className="text-sm font-medium text-text-primary">No active projects</p>
                <p className="mt-1 text-xs text-text-muted">
                  Create albums, EPs, or singles in the projects workspace.
                </p>
                <Link
                  href="/projects"
                  className="mt-4 inline-flex h-8 items-center rounded-lg border border-border-default bg-bg-surface px-3 text-xs font-medium text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                >
                  Create Project
                </Link>
              </div>
            ) : (
              activeProjects.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-border-subtle bg-bg-surface/40 p-3.5 transition-colors hover:border-accent-600/30 hover:bg-bg-hover"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-text-primary truncate">{p.title}</p>
                    <StatusBadge status={p.status ?? 'in-progress'} />
                  </div>
                  <p className="mt-0.5 text-xs text-text-muted">
                    {p.artists?.name || 'Unassigned Artist'} · {p.type || 'Standard'}
                  </p>
                  <div className="mt-3">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-text-tertiary">Completion</span>
                      <span className="font-mono font-medium text-accent-400 tabular-nums">
                        {p.progress ?? 0}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-bg-surface overflow-hidden border border-border-subtle">
                      <div
                        className="h-full bg-accent-500 rounded-full transition-all"
                        style={{ width: `${p.progress ?? 0}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Secondary Operations Row: Room Activity + Billing/Audio Quick Launch */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Room Utilization Snapshot</CardTitle>
              <CardDescription>Booked session hours by recording space</CardDescription>
            </div>
            <Link
              href="/rooms"
              className="text-xs font-medium text-accent-400 hover:text-accent-300 transition-colors"
            >
              Manage Rooms →
            </Link>
          </CardHeader>
          <CardContent className="space-y-3.5">
            {roomUtilization.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border-default py-8 text-center">
                <Sliders weight="duotone" className="size-7 text-text-muted mb-2" />
                <p className="text-xs text-text-secondary">
                  No studio rooms configured yet.
                </p>
              </div>
            ) : (
              roomUtilization.map((room) => {
                const widthPct = Math.round((room.hours / maxRoomHours) * 100)
                return (
                  <div key={room.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-text-primary">{room.name}</span>
                      <span className="font-mono text-text-secondary tabular-nums">
                        {room.sessions} sessions · {room.hours.toFixed(1)} hrs
                        {room.hourlyRate ? ` · ₹${room.hourlyRate}/hr` : ''}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-bg-surface border border-border-subtle">
                      <div
                        className="h-full rounded-full bg-accent-600 transition-all"
                        style={{ width: `${room.hours > 0 ? Math.max(6, widthPct) : 0}%` }}
                      />
                    </div>
                  </div>
                )
              })
            )}
          </CardContent>
        </Card>

        {canViewBilling ? (
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Revenue Overview</CardTitle>
                <CardDescription>Real invoice ledger summary in INR</CardDescription>
              </div>
              <Link
                href="/invoices"
                className="text-xs font-medium text-accent-400 hover:text-accent-300 transition-colors"
              >
                Open Billing →
              </Link>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="rounded-lg border border-border-subtle bg-bg-surface/60 p-4">
                <div className="flex items-center justify-between text-xs text-text-tertiary">
                  <span>Collected</span>
                  <CurrencyInr weight="bold" className="size-3.5 text-status-success" />
                </div>
                <p className="mt-2 font-mono text-xl font-semibold text-status-success tabular-nums">
                  ₹{paidRevenue.toLocaleString('en-IN')}
                </p>
                <p className="mt-1 text-[11px] text-text-muted">
                  {paidInvoicesCount} settled invoice{paidInvoicesCount === 1 ? '' : 's'}
                </p>
              </div>
              <div className="rounded-lg border border-border-subtle bg-bg-surface/60 p-4">
                <div className="flex items-center justify-between text-xs text-text-tertiary">
                  <span>Outstanding Due</span>
                  <CurrencyInr weight="bold" className="size-3.5 text-accent-400" />
                </div>
                <p className="mt-2 font-mono text-xl font-semibold text-accent-400 tabular-nums">
                  ₹{unpaidRevenue.toLocaleString('en-IN')}
                </p>
                <p className="mt-1 text-[11px] text-text-muted">
                  {unpaidInvoicesCount} awaiting payment
                </p>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Engineering Quick Tools</CardTitle>
                <CardDescription>Session telemetry and mastering diagnostics</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Link
                href="/audio-analysis"
                className="flex items-center gap-3 rounded-lg border border-border-subtle bg-bg-surface/60 p-4 transition-colors hover:border-accent-600/35 hover:bg-bg-hover"
              >
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-600/12 text-accent-400">
                  <Waveform weight="duotone" className="size-5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-text-primary">Audio Analysis DSP</p>
                  <p className="text-[11px] text-text-muted">Inspect peak, RMS &amp; LUFS</p>
                </div>
              </Link>
              <Link
                href="/analytics"
                className="flex items-center gap-3 rounded-lg border border-border-subtle bg-bg-surface/60 p-4 transition-colors hover:border-magenta/35 hover:bg-bg-hover"
              >
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-magenta/12 text-rose">
                  <ChartBar weight="duotone" className="size-5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-text-primary">Studio Analytics</p>
                  <p className="text-[11px] text-text-muted">Session yield &amp; retention</p>
                </div>
              </Link>
            </CardContent>
          </Card>
        )}
      </div>
    </FadeIn>
  )
}
