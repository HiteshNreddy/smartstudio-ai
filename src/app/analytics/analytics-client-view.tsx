'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowUpRight, CalendarCheck, ChartBar, WarningCircle } from '@phosphor-icons/react'
import { KPICard } from '@/components/shared/kpi-card'
import { PageHeader } from '@/components/shared/page-header'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

export interface AnalyticsData {
  timeRange: string
  totalRevenue: number
  pendingRevenue: number
  totalInvoicesCount: number
  paidInvoicesCount: number
  totalSessions: number
  completedSessions: number
  confirmedSessions: number
  totalBookedHours: number
  utilizationRate: number
  uniqueArtistsCount: number
  repeatArtistRate: number
  roomStats: Array<{
    id: string
    name: string
    hourlyRate: number | null
    sessionCount: number
    bookedHours: number
    revenue: number
  }>
  statusBreakdown: {
    completed: number
    confirmed: number
    pending: number
    cancelled: number
    in_progress: number
  }
}

interface AnalyticsClientViewProps {
  data: AnalyticsData
  isConfigured: boolean
  canViewBilling?: boolean
}

const RANGE_OPTIONS = [
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: '90d', label: '90 Days' },
  { id: 'all', label: 'All Time' },
]

export default function AnalyticsClientView({
  data,
  isConfigured,
  canViewBilling = true,
}: AnalyticsClientViewProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const currentRange = searchParams.get('range') || '30d'

  const handleRangeChange = (range: string) => {
    router.push(`/analytics?range=${range}`)
  }

  const maxRoomRevenue = Math.max(1, ...data.roomStats.map((r) => r.revenue))

  const distributionRows = [
    {
      label: 'Confirmed',
      count: data.statusBreakdown.confirmed,
      barClass: 'bg-status-success',
    },
    {
      label: 'Completed',
      count: data.statusBreakdown.completed,
      barClass: 'bg-status-info',
    },
    {
      label: 'In Progress',
      count: data.statusBreakdown.in_progress,
      barClass: 'bg-accent-400',
    },
    {
      label: 'Pending Approval',
      count: data.statusBreakdown.pending,
      barClass: 'bg-status-warning',
    },
    {
      label: 'Cancelled',
      count: data.statusBreakdown.cancelled,
      barClass: 'bg-status-error/70',
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Studio Intelligence"
        badge={
          <Badge variant="gold" className="font-mono uppercase">
            {currentRange === 'all' ? 'All Time' : `Last ${currentRange}`}
          </Badge>
        }
        description="Verified studio revenue, space utilization, session throughput, and repeat-client retention."
        actions={
          <Tabs value={currentRange} onValueChange={handleRangeChange}>
            <TabsList>
              {RANGE_OPTIONS.map((pill) => (
                <TabsTrigger key={pill.id} value={pill.id} className="text-xs">
                  {pill.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        }
      />

      {!isConfigured && (
        <Card className="border-status-warning/40 bg-status-warning/10">
          <CardContent className="flex items-start gap-3 p-4">
            <WarningCircle weight="fill" className="mt-0.5 size-5 shrink-0 text-status-warning" />
            <p className="text-xs text-text-secondary">
              Connect Supabase in <code className="font-mono text-accent-400">.env.local</code> to
              aggregate real financial and booking analytics.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Animated KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {canViewBilling ? (
          <KPICard
            label="Paid Revenue"
            value={data.totalRevenue}
            prefix="₹"
            iconName="currency"
            accent="success"
            subtitle={
              data.pendingRevenue > 0
                ? `₹${data.pendingRevenue.toLocaleString('en-IN')} pending across ${data.totalInvoicesCount} invoices`
                : `${data.paidInvoicesCount} paid invoices settled`
            }
          />
        ) : (
          <Card className="border-border-subtle bg-bg-secondary/70">
            <CardContent className="flex h-full flex-col justify-between p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-text-secondary">Revenue & Billing</span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  Restricted
                </Badge>
              </div>
              <p className="mt-3 text-sm font-semibold text-text-primary">
                Owner / Admin Access Only
              </p>
              <p className="mt-1 text-[11px] text-text-muted">
                Financial revenue metrics are hidden for engineer accounts.
              </p>
            </CardContent>
          </Card>
        )}
        <KPICard
          label="Room Utilization"
          value={Math.round(data.utilizationRate * 10) / 10}
          suffix="%"
          iconName="chart"
          accent="gold"
          subtitle={`${data.totalBookedHours.toFixed(1)} hrs booked (10h/day baseline)`}
        />
        <KPICard
          label="Completed Sessions"
          value={data.completedSessions}
          iconName="calendar"
          subtitle={`${data.confirmedSessions} upcoming · ${data.totalSessions} total logged`}
        />
        <KPICard
          label="Client Retention"
          value={Math.round(data.repeatArtistRate)}
          suffix="%"
          iconName="users"
          accent="magenta"
          subtitle={`${data.uniqueArtistsCount} unique booked ${
            data.uniqueArtistsCount === 1 ? 'artist' : 'artists'
          }`}
        />
      </div>

      {/* Main Analytics Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Room Performance & Estimated Yield */}
        <Card className="lg:col-span-2 overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between border-b border-border-subtle pb-4">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ChartBar weight="duotone" className="size-4 text-accent-400" />
                Room Utilization & Yield
              </CardTitle>
              <CardDescription className="mt-0.5">
                Session volume, cumulative hours, and estimated rate yield per room.
              </CardDescription>
            </div>
            <Link
              href="/rooms"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent-400 transition-colors hover:text-accent-300"
            >
              Manage Rooms
              <ArrowUpRight className="size-3.5" />
            </Link>
          </CardHeader>

          {data.roomStats.length === 0 ? (
            <CardContent className="py-12 text-center text-xs text-text-muted">
              No rooms registered in this studio yet.
            </CardContent>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Room</TableHead>
                  <TableHead>Hourly Rate</TableHead>
                  <TableHead>Sessions</TableHead>
                  <TableHead>Booked Hours</TableHead>
                  <TableHead className="text-right">Estimated Yield</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.roomStats.map((room) => {
                  const sharePct = Math.round((room.revenue / maxRoomRevenue) * 100)
                  return (
                    <TableRow key={room.id}>
                      <TableCell>
                        <p className="font-medium text-text-primary">{room.name}</p>
                        <div className="mt-1.5 h-1.5 w-28 overflow-hidden rounded-full bg-bg-elevated">
                          <div
                            className="h-full rounded-full bg-accent-400 transition-all duration-300"
                            style={{ width: `${sharePct}%` }}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-text-secondary">
                        {room.hourlyRate ? `₹${room.hourlyRate.toLocaleString('en-IN')}/hr` : 'Custom'}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-xs">
                          {room.sessionCount}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums text-text-secondary">
                        {room.bookedHours.toFixed(1)} hrs
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm font-semibold tabular-nums text-accent-400">
                        ₹{room.revenue.toLocaleString('en-IN')}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </Card>

        {/* Booking Lifecycle Distribution */}
        <Card className="flex flex-col justify-between">
          <CardHeader className="border-b border-border-subtle pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarCheck weight="duotone" className="size-4 text-accent-400" />
              Booking Distribution
            </CardTitle>
            <CardDescription>
              Lifecycle status breakdown across logged sessions in range.
            </CardDescription>
          </CardHeader>

          <CardContent className="flex-1 space-y-4 pt-5">
            {distributionRows.map((row) => {
              const pct = data.totalSessions
                ? Math.round((row.count / data.totalSessions) * 100)
                : 0
              return (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-text-secondary">{row.label}</span>
                    <span className="font-mono font-semibold tabular-nums text-text-primary">
                      {row.count}{' '}
                      <span className="text-[11px] font-normal text-text-muted">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-bg-elevated">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${row.barClass}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </CardContent>

          <div className="flex items-center justify-between border-t border-border-subtle px-6 py-4 text-xs">
            <span className="text-text-muted">Total Logged Sessions</span>
            <span className="font-mono font-bold tabular-nums text-text-primary">
              {data.totalSessions}
            </span>
          </div>
        </Card>
      </div>
    </div>
  )
}
