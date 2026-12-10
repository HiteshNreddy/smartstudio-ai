'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  ArrowUpRight,
  Buildings,
  ClockClockwise,
  Database as DatabaseIcon,
  MagnifyingGlass,
  MicrophoneStage,
  PlugsConnected,
  ShieldCheck,
  UsersThree,
} from '@phosphor-icons/react'
import { PageHeader } from '@/components/shared/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { FieldLabel, FormSelect } from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { Database, UserRole } from '@/lib/supabase/database.types'
import { updateStaffRoleAction, updateStudioSettingsAction } from './actions'

type RoomRow = Database['public']['Tables']['rooms']['Row']
type AuditLogRow = Database['public']['Tables']['audit_logs']['Row']

export interface StaffMemberItem {
  id: string
  user_id: string
  role: UserRole
  created_at: string
  full_name: string | null
}

export interface IntegrationItem {
  name: string
  status: string
  connected: boolean
  description: string
}

interface SettingsClientViewProps {
  studio: {
    id: string
    name: string
    slug: string
    timezone: string
    opening_hour: number
    closing_hour: number
  }
  userEmail: string
  currentUserId: string
  userRole: UserRole
  rooms: RoomRow[]
  staffMembers: StaffMemberItem[]
  auditLogs: AuditLogRow[]
  integrations: IntegrationItem[]
}

const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'UTC',
]

export default function SettingsClientView({
  studio,
  userEmail,
  currentUserId,
  userRole,
  rooms,
  staffMembers,
  auditLogs,
  integrations,
}: SettingsClientViewProps) {
  const isOwner = userRole === 'owner'
  const [studioName, setStudioName] = useState(studio.name)
  const [timezone, setTimezone] = useState(studio.timezone || 'Asia/Kolkata')
  const [openingHour, setOpeningHour] = useState(String(studio.opening_hour ?? 8))
  const [closingHour, setClosingHour] = useState(String(studio.closing_hour ?? 23))
  const [auditSearch, setAuditSearch] = useState('')
  const [auditTargetFilter, setAuditTargetFilter] = useState<string>('all')
  const [isPending, startTransition] = useTransition()

  const auditTargetTypes = useMemo(() => {
    const set = new Set<string>()
    for (const row of auditLogs) {
      if (row.entity_type) set.add(row.entity_type)
    }
    return ['all', ...Array.from(set)]
  }, [auditLogs])

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase()
    return auditLogs.filter((row) => {
      const matchesTarget = auditTargetFilter === 'all' || row.entity_type === auditTargetFilter
      const matchesQuery =
        !q ||
        row.action.toLowerCase().includes(q) ||
        row.entity_type.toLowerCase().includes(q) ||
        JSON.stringify(row.details ?? {}).toLowerCase().includes(q)
      return matchesTarget && matchesQuery
    })
  }, [auditLogs, auditTargetFilter, auditSearch])

  const handleSaveStudio = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    startTransition(async () => {
      const res = await updateStudioSettingsAction({}, formData)
      if (res.error) {
        toast.error(res.error)
      } else {
        toast.success('Studio organization settings updated')
      }
    })
  }

  const handleRoleChange = (membershipId: string, nextRole: UserRole) => {
    startTransition(async () => {
      const res = await updateStaffRoleAction(membershipId, nextRole)
      if (res.error) {
        toast.error(res.error)
      } else {
        toast.success(`Staff role updated to ${nextRole}`)
      }
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Studio Settings"
        badge={
          <Badge variant="gold" className="font-mono uppercase">
            Role: {userRole}
          </Badge>
        }
        description="Studio organization profile, operating hours, staff permissions, integrations, and security audit trail."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Studio Organization & Operating Hours */}
        <Card>
          <CardHeader className="border-b border-border-subtle pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <Buildings weight="duotone" className="size-4 text-accent-400" />
              Studio Organization & Operating Hours
            </CardTitle>
            <CardDescription>
              {isOwner
                ? 'Update your studio name, timezone, and daily session hours.'
                : 'Read-only view. Only studio owners can modify organization settings.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5">
            <form onSubmit={handleSaveStudio} className="space-y-4">
              <div>
                <FieldLabel htmlFor="settings-studio-name" required>
                  Studio Name
                </FieldLabel>
                <Input
                  id="settings-studio-name"
                  name="name"
                  type="text"
                  value={studioName}
                  onChange={(e) => setStudioName(e.target.value)}
                  readOnly={!isOwner}
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <FieldLabel htmlFor="settings-timezone">Studio Timezone</FieldLabel>
                  <FormSelect
                    id="settings-timezone"
                    name="timezone"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    disabled={!isOwner}
                  >
                    {!COMMON_TIMEZONES.includes(timezone) && (
                      <option value={timezone}>{timezone}</option>
                    )}
                    {COMMON_TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </FormSelect>
                </div>

                <div>
                  <FieldLabel htmlFor="settings-opening-hour">Opening Hour (0–23)</FieldLabel>
                  <Input
                    id="settings-opening-hour"
                    name="opening_hour"
                    type="number"
                    min={0}
                    max={23}
                    value={openingHour}
                    onChange={(e) => setOpeningHour(e.target.value)}
                    readOnly={!isOwner}
                    className="font-mono"
                  />
                </div>

                <div>
                  <FieldLabel htmlFor="settings-closing-hour">Closing Hour (1–24)</FieldLabel>
                  <Input
                    id="settings-closing-hour"
                    name="closing_hour"
                    type="number"
                    min={1}
                    max={24}
                    value={closingHour}
                    onChange={(e) => setClosingHour(e.target.value)}
                    readOnly={!isOwner}
                    className="font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <FieldLabel htmlFor="settings-studio-slug">URL Identifier (Slug)</FieldLabel>
                  <Input
                    id="settings-studio-slug"
                    type="text"
                    value={studio.slug}
                    readOnly
                    className="cursor-default font-mono text-text-secondary"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="settings-user-email">Account Email</FieldLabel>
                  <Input
                    id="settings-user-email"
                    type="text"
                    value={userEmail}
                    readOnly
                    className="cursor-default"
                  />
                </div>
              </div>

              {isOwner && (
                <div className="flex justify-end pt-1">
                  <Button type="submit" disabled={isPending}>
                    {isPending ? 'Saving...' : 'Save Studio Settings'}
                  </Button>
                </div>
              )}
            </form>
          </CardContent>
        </Card>

        {/* External Integrations */}
        <Card>
          <CardHeader className="border-b border-border-subtle pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <PlugsConnected weight="duotone" className="size-4 text-accent-400" />
              External Integrations
            </CardTitle>
            <CardDescription>
              Live server-side configuration status of communications, billing, and AI services.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-5">
            {integrations.map((item) => (
              <div
                key={item.name}
                className="flex items-start justify-between gap-3 rounded-lg border border-border-subtle bg-bg-surface/60 p-3.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <DatabaseIcon className="size-3.5 text-text-tertiary" />
                    <p className="text-sm font-medium text-text-primary">{item.name}</p>
                  </div>
                  <p className="mt-1 text-xs text-text-muted">{item.description}</p>
                </div>
                <Badge
                  variant={item.connected ? 'success' : 'outline'}
                  className="shrink-0 text-[10px]"
                >
                  {item.status}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Staff Directory & Role Management */}
      <Card>
        <CardHeader className="border-b border-border-subtle pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <UsersThree weight="duotone" className="size-4 text-accent-400" />
            Staff Directory & Role Management
          </CardTitle>
          <CardDescription>
            Authorized internal studio personnel. Only studio owners may promote or change staff roles.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Staff Member</TableHead>
                <TableHead>User ID</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead className="text-right">Role</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {staffMembers.map((member) => (
                <TableRow key={member.id}>
                  <TableCell className="font-medium text-text-primary">
                    {member.full_name || 'Studio Staff Member'}
                    {member.user_id === currentUserId && (
                      <Badge variant="gold" className="ml-2 text-[10px]">
                        You
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-text-muted">
                    {member.user_id.slice(0, 8)}…
                  </TableCell>
                  <TableCell className="font-mono text-xs text-text-secondary">
                    {new Date(member.created_at).toLocaleDateString('en-IN')}
                  </TableCell>
                  <TableCell className="text-right">
                    {isOwner ? (
                      <FormSelect
                        aria-label={`Role for ${member.full_name || member.user_id}`}
                        value={member.role}
                        disabled={isPending}
                        onChange={(e) =>
                          handleRoleChange(member.id, e.target.value as UserRole)
                        }
                        className="ml-auto h-8 w-36 text-xs capitalize"
                      >
                        <option value="owner">owner</option>
                        <option value="admin">admin</option>
                        <option value="engineer">engineer</option>
                      </FormSelect>
                    ) : (
                      <Badge variant="outline" className="font-mono uppercase text-[10px]">
                        {member.role}
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Owner-Only Security Audit Logs Viewer */}
      {isOwner ? (
        <Card>
          <CardHeader className="border-b border-border-subtle pb-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck weight="duotone" className="size-4 text-accent-400" />
                  Security & Operations Audit Logs
                </CardTitle>
                <CardDescription className="mt-0.5">
                  Owner-only immutable log of communication deliveries, billing updates, and role changes.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <FormSelect
                  aria-label="Filter audit target type"
                  value={auditTargetFilter}
                  onChange={(e) => setAuditTargetFilter(e.target.value)}
                  className="h-8 w-40 text-xs"
                >
                  {auditTargetTypes.map((t) => (
                    <option key={t} value={t}>
                      {t === 'all' ? 'All Targets' : t}
                    </option>
                  ))}
                </FormSelect>
                <div className="relative w-56">
                  <MagnifyingGlass className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-muted" />
                  <Input
                    type="search"
                    placeholder="Filter action or metadata..."
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    className="h-8 pl-8 text-xs"
                  />
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {filteredAuditLogs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center text-xs text-text-muted">
                <ClockClockwise className="mb-2 size-6 text-text-tertiary" />
                No audit log events match the current filter.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Target</TableHead>
                    <TableHead>Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredAuditLogs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="font-mono text-[11px] text-text-muted whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString('en-IN')}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {log.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-text-secondary">
                        {log.entity_type}
                        {log.entity_id ? ` · ${log.entity_id.slice(0, 8)}` : ''}
                      </TableCell>
                      <TableCell className="max-w-xs truncate font-mono text-[11px] text-text-muted">
                        {JSON.stringify(log.details ?? {})}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card className="border-border-subtle bg-bg-secondary/60">
          <CardContent className="flex items-center gap-3 p-4 text-xs text-text-muted">
            <ShieldCheck className="size-4 shrink-0 text-text-tertiary" />
            Audit log inspection is restricted to studio owners.
          </CardContent>
        </Card>
      )}

      {/* Studio Rooms Directory */}
      <Card>
        <CardHeader className="flex flex-col gap-3 border-b border-border-subtle pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <MicrophoneStage weight="duotone" className="size-4 text-accent-400" />
              Studio Rooms & Spaces
            </CardTitle>
            <CardDescription className="mt-0.5">
              Configured physical recording rooms available for booking and billing.
            </CardDescription>
          </div>
          <div className="flex items-center gap-3 text-xs font-medium">
            <Link
              href="/rooms"
              className="inline-flex items-center gap-1 text-accent-400 hover:text-accent-300"
            >
              Manage Rooms
              <ArrowUpRight className="size-3.5" />
            </Link>
            <Link href="/bookings" className="text-text-secondary hover:text-text-primary">
              View Bookings
            </Link>
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          {rooms.length === 0 ? (
            <p className="py-6 text-center text-xs text-text-muted">
              No rooms configured yet for this studio.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {rooms.map((room) => (
                <div
                  key={room.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-bg-surface/60 p-4 transition-colors hover:border-border-default"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-text-primary">{room.name}</p>
                    <p className="mt-0.5 truncate text-xs text-text-muted">
                      {room.description || 'No description provided'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-sm font-semibold text-accent-400">
                      {room.hourly_rate
                        ? `₹${room.hourly_rate.toLocaleString('en-IN')}/hr`
                        : 'Custom'}
                    </p>
                    <Badge variant="success" className="mt-1 text-[10px]">
                      Active
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
