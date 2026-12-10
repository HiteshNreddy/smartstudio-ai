import Link from 'next/link'
import {
  ArrowRight,
  Bell,
  CalendarBlank,
  FolderOpen,
  MusicNotes,
  Receipt,
} from '@phosphor-icons/react/dist/ssr'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { KPICard } from '@/components/shared/kpi-card'
import { StatusBadge } from '@/components/shared/status-badge'
import { computeInvoiceBalance } from '@/lib/billing/invoice-state'
import { formatUtcIsoInStudioZone } from '@/lib/bookings/schedule'
import { loadCustomerPortalContext } from '@/lib/customer/portal-data'
import { formatFileSize } from '@/lib/audio/analysis'

export const metadata = {
  title: 'Client Portal Overview — SmartStudio AI',
  description: 'Artist self-service overview for sessions, projects, deliverables, and billing.',
}

export default async function CustomerOverviewPage() {
  const ctx = await loadCustomerPortalContext()
  const nowMs = new Date().getTime()

  const upcomingConfirmed = ctx.bookings
    .filter((b) => b.status === 'confirmed' && new Date(b.start_time).getTime() >= nowMs)
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
  const nextSession = upcomingConfirmed[0] ?? null
  const pendingBookingsCount = ctx.bookings.filter((b) => b.status === 'pending').length

  const activeProjects = ctx.projects.filter((p) => p.status !== 'delivered')
  const leadProject = activeProjects[0] ?? ctx.projects[0] ?? null

  const totalDueInr = ctx.invoices
    .filter((inv) => inv.status === 'unpaid' || inv.status === 'partially_paid')
    .reduce(
      (sum, inv) =>
        sum + computeInvoiceBalance(Number(inv.amount), Number(inv.amount_paid || 0)).remaining,
      0
    )

  return (
    <div className="space-y-6">
      {/* Welcome & Account Status Banner */}
      <Card>
        <CardContent className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-accent-400">
              Artist Workspace · {ctx.studioName}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-text-primary">
              Welcome back, {ctx.artist?.name || 'Artist'}
            </h1>
            <p className="mt-1 text-xs text-text-secondary">
              {ctx.artist?.genre || 'Independent Artist'} · {ctx.userEmail}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success" className="uppercase tracking-wider text-[10px]">
              Verified Access
            </Badge>
            <Link
              href="/customer/bookings"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent-500 px-3.5 text-xs font-semibold text-bg-primary transition-colors hover:bg-accent-400"
            >
              <CalendarBlank weight="bold" className="size-3.5" />
              Book Studio Session
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard
          label="Confirmed Upcoming"
          value={upcomingConfirmed.length}
          iconName="calendar"
          subtitle={`${pendingBookingsCount} pending request${pendingBookingsCount === 1 ? '' : 's'}`}
        />
        <KPICard
          label="Active Projects"
          value={activeProjects.length}
          iconName="projects"
          accent="gold"
          subtitle={`${ctx.projects.length} total projects`}
        />
        <KPICard
          label="Music & Deliverables"
          value={ctx.deliverables.length}
          iconName="waveform"
          accent="magenta"
          subtitle={`${ctx.audioAnalyses.length} audio reports`}
        />
        <KPICard
          label="Outstanding Balance"
          value={totalDueInr}
          prefix="₹"
          iconName="currency"
          accent={totalDueInr > 0 ? 'gold' : 'success'}
          subtitle={`${ctx.payments.length} recorded payment${ctx.payments.length === 1 ? '' : 's'}`}
        />
      </div>

      {/* Main Overview Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Next Confirmed Session */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border-subtle pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarBlank weight="duotone" className="size-4 text-accent-400" />
                Next Confirmed Session
              </CardTitle>
              <CardDescription>Studio timezone: {ctx.studioTimezone}</CardDescription>
            </div>
            <Link
              href="/customer/bookings"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent-400 hover:text-accent-300"
            >
              All Bookings <ArrowRight className="size-3" />
            </Link>
          </CardHeader>
          <CardContent className="pt-4">
            {nextSession ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-text-primary">
                      {nextSession.rooms?.name || 'Recording Room'}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-text-secondary">
                      {formatUtcIsoInStudioZone(nextSession.start_time, ctx.studioTimezone).date} ·{' '}
                      {formatUtcIsoInStudioZone(nextSession.start_time, ctx.studioTimezone).time} –{' '}
                      {formatUtcIsoInStudioZone(nextSession.end_time, ctx.studioTimezone).time}
                    </p>
                  </div>
                  <StatusBadge status={nextSession.status} />
                </div>
                {nextSession.notes && (
                  <p className="rounded-lg border border-border-subtle bg-bg-surface p-2.5 text-xs text-text-muted">
                    {nextSession.notes}
                  </p>
                )}
              </div>
            ) : (
              <p className="py-4 text-xs text-text-muted">
                No confirmed upcoming sessions scheduled yet.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Active Project */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border-subtle pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <FolderOpen weight="duotone" className="size-4 text-accent-400" />
                Active Production Project
              </CardTitle>
              <CardDescription>Latest milestone & completion status</CardDescription>
            </div>
            <Link
              href="/customer/projects"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent-400 hover:text-accent-300"
            >
              View Projects <ArrowRight className="size-3" />
            </Link>
          </CardHeader>
          <CardContent className="pt-4">
            {leadProject ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-text-primary">{leadProject.title}</p>
                    <p className="text-xs text-text-muted">
                      {leadProject.type || 'Production'} · {leadProject.tracks || 1} tracks
                    </p>
                  </div>
                  <StatusBadge status={leadProject.status || 'in-progress'} />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-text-secondary">Progress</span>
                    <span className="font-mono font-semibold text-text-primary">
                      {leadProject.progress ?? 0}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-elevated">
                    <div
                      className="h-full rounded-full bg-accent-400"
                      style={{ width: `${leadProject.progress ?? 0}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <p className="py-4 text-xs text-text-muted">No active production projects yet.</p>
            )}
          </CardContent>
        </Card>

        {/* Recently Uploaded Music & Deliverables */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border-subtle pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <MusicNotes weight="duotone" className="size-4 text-accent-400" />
                Recent Music & Stems
              </CardTitle>
              <CardDescription>Latest masters, stems, and mixes</CardDescription>
            </div>
            <Link
              href="/customer/music"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent-400 hover:text-accent-300"
            >
              Open Library <ArrowRight className="size-3" />
            </Link>
          </CardHeader>
          <CardContent className="pt-4">
            {ctx.deliverables.length === 0 ? (
              <p className="py-4 text-xs text-text-muted">No project deliverables uploaded yet.</p>
            ) : (
              <div className="space-y-2">
                {ctx.deliverables.slice(0, 4).map((del) => (
                  <div
                    key={del.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-surface/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-text-primary">{del.file_name}</p>
                      <p className="font-mono text-[10px] text-text-muted">
                        {del.deliverable_type} · {formatFileSize(del.file_size_bytes)}
                      </p>
                    </div>
                    <Badge variant="outline" className="shrink-0 text-[10px]">
                      {del.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Notifications & Billing Summary */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border-subtle pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Bell weight="duotone" className="size-4 text-accent-400" />
                Recent Studio Updates
              </CardTitle>
              <CardDescription>Activity across bookings, files, and billing</CardDescription>
            </div>
            <Link
              href="/customer/notifications"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent-400 hover:text-accent-300"
            >
              All Updates <ArrowRight className="size-3" />
            </Link>
          </CardHeader>
          <CardContent className="pt-4">
            {ctx.notifications.length === 0 ? (
              <p className="py-4 text-xs text-text-muted">No recent notifications yet.</p>
            ) : (
              <div className="space-y-2">
                {ctx.notifications.slice(0, 4).map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    className="block rounded-lg border border-border-subtle bg-bg-surface/60 px-3 py-2 text-xs transition-colors hover:border-border-default"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium text-text-primary">{item.title}</p>
                      <span className="font-mono text-[10px] text-text-muted">
                        {new Date(item.timestamp).toLocaleDateString('en-IN')}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-text-muted">
                      {item.description}
                    </p>
                  </Link>
                ))}
              </div>
            )}
            <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3 text-xs">
              <span className="flex items-center gap-1.5 text-text-muted">
                <Receipt className="size-3.5" />
                Outstanding Invoices
              </span>
              <Link
                href="/customer/billing"
                className="font-mono font-semibold text-accent-400 hover:text-accent-300"
              >
                ₹{totalDueInr.toLocaleString('en-IN')} →
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
