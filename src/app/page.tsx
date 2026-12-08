import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Warning } from '@phosphor-icons/react/dist/ssr'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { isSupabaseConfigured, getActiveStudio, getAuthenticatedUser } from '@/lib/supabase/auth'
import { PageHeader } from '@/components/shared/page-header'
import { KPICard } from '@/components/shared/kpi-card'
import { FadeIn, StaggerItem, StaggerList } from '@/components/shared/motion'
import { StatusBadge } from '@/components/shared/status-badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { Database } from '@/lib/supabase/database.types'

type BookingRow = Database['public']['Tables']['bookings']['Row']
type ProjectRow = Database['public']['Tables']['projects']['Row']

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

        {/* Zero state dashboard grid */}
        <StaggerList className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StaggerItem>
            <KPICard
              label="Total Bookings"
              value={0}
              subtitle="Awaiting database connection"
              iconName="calendar"
            />
          </StaggerItem>
          <StaggerItem>
            <KPICard
              label="Registered Artists"
              value={0}
              subtitle="Awaiting database connection"
              iconName="users"
            />
          </StaggerItem>
          <StaggerItem>
            <KPICard
              label="Active Projects"
              value={0}
              subtitle="Awaiting database connection"
              iconName="projects"
            />
          </StaggerItem>
          <StaggerItem>
            <KPICard
              label="Studio Rooms"
              value={0}
              subtitle="Awaiting database connection"
              iconName="rooms"
            />
          </StaggerItem>
        </StaggerList>
      </FadeIn>
    )
  }

  const user = await getAuthenticatedUser()
  if (!user) {
    redirect('/login')
  }

  const activeStudio = await getActiveStudio()
  if (!activeStudio) {
    redirect('/onboarding')
  }

  // Redirect clients/artists directly to their dedicated customer portal
  if (activeStudio.role === 'artist') {
    redirect('/customer')
  }

  const studioId = activeStudio.studio.id
  const supabase = await createServerSupabaseClient()

  // Real database metrics queries
  const [artistsRes, bookingsRes, projectsRes, roomsRes, upcomingBookingsRes, activeProjectsRes] =
    await Promise.all([
      supabase.from('artists').select('*', { count: 'exact', head: true }).eq('studio_id', studioId),
      supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('studio_id', studioId),
      supabase.from('projects').select('*', { count: 'exact', head: true }).eq('studio_id', studioId),
      supabase.from('rooms').select('*', { count: 'exact', head: true }).eq('studio_id', studioId),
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
    ])

  const artistsCount = artistsRes.count ?? 0
  const bookingsCount = bookingsRes.count ?? 0
  const projectsCount = projectsRes.count ?? 0
  const roomsCount = roomsRes.count ?? 0
  const upcomingBookings = (upcomingBookingsRes.data as unknown as BookingWithJoins[]) || []
  const activeProjects = (activeProjectsRes.data as unknown as ProjectWithArtist[]) || []

  return (
    <FadeIn className="space-y-6">
      {/* Header */}
      <PageHeader
        title="Dashboard"
        description={
          <>
            Live operations overview for{' '}
            <span className="font-semibold text-accent-400">{activeStudio.studio.name}</span>{' '}
            <span className="font-mono text-xs text-text-muted">({activeStudio.role})</span>
          </>
        }
        actions={
          <>
            <Link
              href="/bookings"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent-600 px-3.5 text-xs font-semibold text-bg-primary transition-colors hover:bg-accent-300"
            >
              + New Booking
            </Link>
            <Link
              href="/projects"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-default bg-bg-surface px-3.5 text-xs font-semibold text-text-secondary transition-colors hover:bg-bg-hover hover:text-text-primary"
            >
              + New Project
            </Link>
          </>
        }
      />

      {/* Animated Stats Grid (NumberFlow) */}
      <StaggerList className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StaggerItem>
          <KPICard
            label="Total Bookings"
            value={bookingsCount}
            subtitle="Scheduled across all rooms"
            href="/bookings"
            iconName="calendar"
          />
        </StaggerItem>
        <StaggerItem>
          <KPICard
            label="Registered Artists"
            value={artistsCount}
            subtitle="Artists in studio CRM"
            href="/artists"
            iconName="users"
            accent="gold"
          />
        </StaggerItem>
        <StaggerItem>
          <KPICard
            label="Active Projects"
            value={projectsCount}
            subtitle="Tracking, mixing, & mastering"
            href="/projects"
            iconName="projects"
          />
        </StaggerItem>
        <StaggerItem>
          <KPICard
            label="Studio Rooms"
            value={roomsCount}
            subtitle="Configured recording spaces"
            href="/rooms"
            iconName="rooms"
          />
        </StaggerItem>
      </StaggerList>

      {/* Two Column Layout: Upcoming Bookings & Active Projects */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Upcoming Bookings */}
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-text-tertiary">
              Upcoming Bookings
            </CardTitle>
            <Link
              href="/bookings"
              className="text-xs font-medium text-accent-400 hover:text-accent-300 transition-colors"
            >
              View Calendar →
            </Link>
          </CardHeader>

          <CardContent className="space-y-3">
            {upcomingBookings.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm font-medium text-text-primary">No bookings scheduled</p>
                <p className="mt-1 text-xs text-text-muted">
                  Schedule recording and mixing sessions to see them appear here.
                </p>
                <div className="mt-4">
                  <Link
                    href="/bookings"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                  >
                    Open Bookings Schedule
                  </Link>
                </div>
              </div>
            ) : (
              upcomingBookings.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border-subtle bg-bg-surface/40 p-3.5 transition-colors hover:border-border-default hover:bg-bg-hover"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-text-primary">
                        {b.artists?.name || 'Unassigned Artist'}
                      </p>
                      <StatusBadge status={b.status} />
                    </div>
                    <p className="mt-1 font-mono text-xs text-text-muted tabular-nums">
                      <span className="font-sans">{b.rooms?.name || 'Studio Room'}</span> ·{' '}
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
                    <p className="text-xs text-text-secondary italic max-w-xs truncate">
                      &quot;{b.notes}&quot;
                    </p>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Active Projects Summary */}
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-text-tertiary">
              Active Projects
            </CardTitle>
            <Link
              href="/projects"
              className="text-xs font-medium text-accent-400 hover:text-accent-300 transition-colors"
            >
              All Projects →
            </Link>
          </CardHeader>

          <CardContent className="space-y-3">
            {activeProjects.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm font-medium text-text-primary">No active projects</p>
                <p className="mt-1 text-xs text-text-muted">
                  Create albums, EPs, or singles in the projects workspace.
                </p>
                <div className="mt-4">
                  <Link
                    href="/projects"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                  >
                    Create Project
                  </Link>
                </div>
              </div>
            ) : (
              activeProjects.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-border-subtle bg-bg-surface/40 p-3.5 transition-all hover:border-accent-600/30 hover:bg-bg-hover"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-text-primary truncate">{p.title}</p>
                    <StatusBadge status={p.status ?? 'in-progress'} />
                  </div>
                  <p className="mt-0.5 text-xs text-text-muted">
                    {p.artists?.name || 'Unassigned Artist'} · {p.type || 'Standard'}
                  </p>
                  <div className="mt-3">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-text-tertiary">Progress</span>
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
    </FadeIn>
  )
}
