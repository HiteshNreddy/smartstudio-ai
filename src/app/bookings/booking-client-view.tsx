'use client'

import { useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'
import {
  CalendarBlank,
  CalendarCheck,
  Check,
  CurrencyInr,
  MagnifyingGlass,
  PencilSimple,
  Play,
  Plus,
  Trash,
  Warning,
  X,
} from '@phosphor-icons/react'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { EmptyState } from '@/components/shared/empty-state'
import { KPICard } from '@/components/shared/kpi-card'
import { FadeIn, StaggerItem, StaggerList } from '@/components/shared/motion'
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
import type { Database, UserRole, BookingStatus } from '@/lib/supabase/database.types'
import {
  createBookingAction,
  updateBookingAction,
  updateBookingStatusAction,
  deleteBookingAction,
  provisionDefaultRoomsAction,
  type BookingActionState,
} from './actions'
import { calculateEstimatedBookingCost, formatCurrencyINR } from './pricing'
import {
  DEFAULT_STUDIO_TIMEZONE,
  formatUtcIsoInStudioZone,
  getBusyRoomSlotsForDate,
} from '@/lib/bookings/schedule'

type BookingRow = Database['public']['Tables']['bookings']['Row']
type RoomRow = Database['public']['Tables']['rooms']['Row']
type ArtistRow = Database['public']['Tables']['artists']['Row']

export interface BookingWithDetails extends BookingRow {
  rooms?: { name: string } | null
  artists?: { name: string } | null
}

interface BookingClientViewProps {
  bookings: BookingWithDetails[]
  rooms: RoomRow[]
  artists: ArtistRow[]
  isConfigured: boolean
  userRole?: UserRole
  studioTimezone?: string
  openingHour?: number
  closingHour?: number
}

const DURATION_PRESETS = [
  { value: 1, label: '1h' },
  { value: 2, label: '2h' },
  { value: 4, label: '4h' },
  { value: 6, label: '6h' },
  { value: 8, label: '8h' },
]

export default function BookingClientView({
  bookings,
  rooms,
  artists,
  isConfigured,
  userRole,
  studioTimezone = DEFAULT_STUDIO_TIMEZONE,
  openingHour = 8,
  closingHour = 23,
}: BookingClientViewProps) {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingBooking, setEditingBooking] = useState<BookingWithDetails | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all')
  const [viewMode, setViewMode] = useState<'table' | 'agenda'>('table')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedRoomId, setSelectedRoomId] = useState<string>('')
  const [selectedArtistId, setSelectedArtistId] = useState<string>('')
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    formatUtcIsoInStudioZone(new Date().toISOString(), studioTimezone).date
  )
  const [selectedStartTime, setSelectedStartTime] = useState<string>('14:00')
  const [selectedDuration, setSelectedDuration] = useState<number>(2)
  const [selectedStatus, setSelectedStatus] = useState<BookingStatus>('pending')
  const [notesInput, setNotesInput] = useState<string>('')
  const [formState, setFormState] = useState<BookingActionState>({})
  const [provisionFeedback, setProvisionFeedback] = useState<{
    error?: string
    success?: string
  } | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const isStaff = userRole === 'owner' || userRole === 'admin' || userRole === 'engineer'
  const canProvisionRooms = (userRole === 'owner' || userRole === 'admin') && isConfigured

  const selectedRoom = rooms.find((r) => r.id === selectedRoomId)
  const estimatedCost = calculateEstimatedBookingCost(
    selectedRoom?.hourly_rate,
    selectedDuration
  )

  const handleProvisionRooms = () => {
    setProvisionFeedback(null)
    startTransition(async () => {
      const res = await provisionDefaultRoomsAction()
      if (res.error) {
        setProvisionFeedback({ error: res.error })
        toast.error(res.error)
      } else {
        const msg =
          'Default studio rooms (Studio A, Studio B, Vocal Booth) provisioned successfully.'
        setProvisionFeedback({ success: msg })
        toast.success('Default studio rooms provisioned')
      }
    })
  }

  const todayStr = formatUtcIsoInStudioZone(new Date().toISOString(), studioTimezone).date

  const busySlotsForSelectedRoom = useMemo(() => {
    if (!selectedRoomId || !selectedDate) return []
    return getBusyRoomSlotsForDate(
      bookings.filter((b) => b.id !== editingBooking?.id),
      selectedRoomId,
      selectedDate,
      studioTimezone
    )
  }, [bookings, selectedRoomId, selectedDate, studioTimezone, editingBooking])

  const openModal = () => {
    setFormState({})
    setEditingBooking(null)
    setSelectedRoomId('')
    setSelectedArtistId('')
    setSelectedDate(todayStr)
    setSelectedStartTime('14:00')
    setSelectedDuration(2)
    setSelectedStatus('pending')
    setNotesInput('')
    setIsModalOpen(true)
  }

  const openEditModal = (booking: BookingWithDetails) => {
    const startParts = formatUtcIsoInStudioZone(booking.start_time, studioTimezone)
    const durationHrs = Math.max(
      0.5,
      Math.round(
        ((new Date(booking.end_time).getTime() - new Date(booking.start_time).getTime()) /
          (1000 * 60 * 60)) *
          2
      ) / 2
    )
    setFormState({})
    setEditingBooking(booking)
    setSelectedRoomId(booking.room_id)
    setSelectedArtistId(booking.artist_id)
    setSelectedDate(startParts.date)
    setSelectedStartTime(startParts.time)
    setSelectedDuration(durationHrs)
    setSelectedStatus(booking.status)
    setNotesInput(booking.notes || '')
    setIsModalOpen(true)
  }

  const closeModal = () => {
    setIsModalOpen(false)
    setEditingBooking(null)
    setFormState({})
    setSelectedRoomId('')
    setSelectedArtistId('')
    setSelectedDuration(2)
    setNotesInput('')
  }

  const handleSubmit = (formData: FormData) => {
    startTransition(async () => {
      const res = editingBooking
        ? await updateBookingAction(editingBooking.id, formData)
        : await createBookingAction({}, formData)
      if (res.error) {
        setFormState(res)
        toast.error(res.error)
      } else {
        closeModal()
        toast.success(editingBooking ? 'Booking updated' : 'Studio session scheduled')
      }
    })
  }

  const handleStatusChange = (bookingId: string, status: BookingStatus) => {
    startTransition(async () => {
      const res = await updateBookingStatusAction(bookingId, status)
      if (res.error) {
        toast.error(res.error)
      } else {
        toast.success(`Booking marked ${status.replace('_', ' ')}`)
      }
    })
  }

  const handleDelete = (bookingId: string) => {
    setPendingDeleteId(bookingId)
  }

  const confirmDeleteBooking = () => {
    if (!pendingDeleteId) return
    const targetId = pendingDeleteId
    startTransition(async () => {
      const res = await deleteBookingAction(targetId)
      setPendingDeleteId(null)
      if (res.error) {
        toast.error(res.error)
      } else {
        toast.success('Booking removed from schedule')
      }
    })
  }

  const confirmedCount = bookings.filter((b) => b.status === 'confirmed').length
  const pendingCount = bookings.filter((b) => b.status === 'pending').length

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      const matchesStatus = statusFilter === 'all' || b.status === statusFilter
      const q = searchQuery.trim().toLowerCase()
      const matchesSearch =
        !q ||
        (b.artists?.name || '').toLowerCase().includes(q) ||
        (b.rooms?.name || '').toLowerCase().includes(q) ||
        (b.notes || '').toLowerCase().includes(q)
      return matchesStatus && matchesSearch
    })
  }, [bookings, statusFilter, searchQuery])

  const agendaGroups = useMemo(() => {
    const groups = new Map<string, BookingWithDetails[]>()
    for (const b of filteredBookings) {
      const dayKey = new Date(b.start_time).toLocaleDateString('en-IN', {
        timeZone: studioTimezone,
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
      const existing = groups.get(dayKey) ?? []
      existing.push(b)
      groups.set(dayKey, existing)
    }
    return Array.from(groups.entries())
  }, [filteredBookings, studioTimezone])

  return (
    <FadeIn className="space-y-6">
      <PageHeader
        title="Bookings & Schedule"
        description="Manage studio room sessions, time slots, and real-time cost estimates."
        actions={
          isStaff && isConfigured ? (
            <Button onClick={openModal}>
              <Plus weight="bold" className="size-4" />
              New Booking
            </Button>
          ) : undefined
        }
      />

      {!isConfigured && (
        <div className="flex items-center gap-3 rounded-xl border border-status-warning/35 bg-status-warning/10 p-4 text-xs text-status-warning">
          <Warning weight="duotone" className="size-5 shrink-0" />
          <span>Supabase is not configured. Add credentials to .env.local to manage bookings.</span>
        </div>
      )}

      {provisionFeedback?.error && (
        <div className="rounded-xl border border-status-error/30 bg-status-error/10 p-4 text-xs text-status-error">
          {provisionFeedback.error}
        </div>
      )}
      {provisionFeedback?.success && (
        <div className="rounded-xl border border-status-success/30 bg-status-success/10 p-4 text-xs text-status-success">
          {provisionFeedback.success}
        </div>
      )}

      {/* Animated KPI Strip */}
      <StaggerList className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StaggerItem>
          <KPICard
            label="Total Bookings"
            value={bookings.length}
            subtitle={`${confirmedCount} confirmed · ${pendingCount} pending`}
            iconName="calendar"
          />
        </StaggerItem>
        <StaggerItem>
          <KPICard
            label="Confirmed Sessions"
            value={confirmedCount}
            subtitle="Ready on studio calendar"
            iconName="clock"
            accent="success"
          />
        </StaggerItem>
        <StaggerItem>
          <KPICard
            label="Studio Rooms"
            value={rooms.length}
            subtitle="Available recording spaces"
            iconName="rooms"
            accent="gold"
          />
        </StaggerItem>
      </StaggerList>

      {bookings.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck weight="duotone" className="size-6" />}
          title="No sessions booked yet"
          description={
            rooms.length === 0
              ? 'To schedule a booking, studio rooms must be registered first.'
              : artists.length === 0
              ? 'To schedule a booking, add at least one artist in Artists & CRM first.'
              : 'Create a room booking to schedule studio recording, mixing, or rehearsal time.'
          }
          action={
            isStaff && isConfigured ? (
              <Button onClick={openModal}>
                <Plus weight="bold" className="size-3.5" />
                Create Booking
              </Button>
            ) : undefined
          }
        >
          {rooms.length === 0 && (
            <div className="mx-auto mt-5 max-w-md rounded-xl border border-border-default bg-bg-surface/70 p-4 text-left">
              <p className="text-xs font-semibold text-text-primary">
                Studio Rooms Not Yet Initialized
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-text-secondary">
                Recording rooms must be registered before scheduling sessions. You can initialize default rooms (Studio A, Studio B, Vocal Booth).
              </p>
              {canProvisionRooms ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleProvisionRooms}
                  disabled={isPending}
                  className="mt-3"
                >
                  {isPending ? 'Provisioning Rooms...' : 'Provision Default Studio Rooms'}
                </Button>
              ) : (
                <p className="mt-2 text-[11px] italic text-text-muted">
                  Contact a studio owner or admin to provision rooms.
                </p>
              )}
            </div>
          )}
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {/* Toolbar: Search, Status Pills & View Switcher */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-secondary p-1">
              {(['all', 'pending', 'confirmed', 'in_progress', 'completed', 'cancelled'] as const).map(
                (status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                      statusFilter === status
                        ? 'bg-accent-600/15 text-accent-400 border border-accent-600/30'
                        : 'text-text-secondary hover:text-text-primary hover:bg-bg-hover'
                    }`}
                  >
                    {status.replace('_', ' ')}
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <div className="relative flex-1 sm:w-64">
                <MagnifyingGlass
                  weight="bold"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-text-muted"
                />
                <Input
                  type="search"
                  placeholder="Search artist, room, notes..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 text-xs"
                />
              </div>

              <div className="flex items-center rounded-lg border border-border-default bg-bg-surface p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-bg-elevated text-text-primary'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  List
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('agenda')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    viewMode === 'agenda'
                      ? 'bg-bg-elevated text-text-primary'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  Calendar
                </button>
              </div>
            </div>
          </div>

          {filteredBookings.length === 0 ? (
            <EmptyState
              icon={<CalendarBlank weight="duotone" className="size-6" />}
              title="No matching bookings"
              description="Try clearing your search or switching the status filter above."
            />
          ) : viewMode === 'agenda' ? (
            <div className="space-y-4">
              {agendaGroups.map(([dayLabel, dayBookings]) => (
                <Card key={dayLabel}>
                  <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3">
                    <div className="flex items-center gap-2">
                      <CalendarBlank weight="duotone" className="size-4 text-accent-400" />
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-text-primary">
                        {dayLabel}
                      </h3>
                    </div>
                    <Badge variant="default" className="font-mono">
                      {dayBookings.length} session{dayBookings.length === 1 ? '' : 's'}
                    </Badge>
                  </div>
                  <CardContent className="divide-y divide-border-subtle p-0">
                    {dayBookings.map((booking) => {
                      const start = new Date(booking.start_time)
                      const end = new Date(booking.end_time)
                      const diffHours = (
                        (end.getTime() - start.getTime()) /
                        (1000 * 60 * 60)
                      ).toFixed(1)

                      return (
                        <div
                          key={booking.id}
                          className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between hover:bg-bg-hover/50"
                        >
                          <div className="flex items-start gap-4 min-w-0">
                            <div className="shrink-0 rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1.5 text-center font-mono">
                              <p className="text-xs font-semibold text-accent-400 tabular-nums">
                                {formatUtcIsoInStudioZone(booking.start_time, studioTimezone).time}
                              </p>
                              <p className="text-[10px] text-text-muted tabular-nums">
                                {diffHours}h
                              </p>
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-text-primary truncate">
                                  {booking.artists?.name || 'Unnamed Artist'}
                                </p>
                                <StatusBadge status={booking.status} />
                              </div>
                              <p className="mt-0.5 text-xs text-text-secondary">
                                {booking.rooms?.name || 'Room Space'}
                                {booking.notes ? ` · "${booking.notes}"` : ''}
                              </p>
                            </div>
                          </div>

                          {isStaff && (
                            <div className="flex flex-wrap items-center gap-1.5 self-end sm:self-center">
                              <Button
                                size="xs"
                                variant="ghost"
                                onClick={() => openEditModal(booking)}
                              >
                                <PencilSimple weight="bold" className="size-3" />
                                Edit
                              </Button>
                              {booking.status === 'pending' && (
                                <Button
                                  size="xs"
                                  variant="secondary"
                                  onClick={() => handleStatusChange(booking.id, 'confirmed')}
                                >
                                  <Check weight="bold" className="size-3 text-status-success" />
                                  Confirm
                                </Button>
                              )}
                              {booking.status === 'confirmed' && (
                                <Button
                                  size="xs"
                                  variant="secondary"
                                  onClick={() => handleStatusChange(booking.id, 'in_progress')}
                                >
                                  <Play weight="bold" className="size-3 text-accent-400" />
                                  Start
                                </Button>
                              )}
                              {booking.status === 'in_progress' && (
                                <Button
                                  size="xs"
                                  variant="secondary"
                                  onClick={() => handleStatusChange(booking.id, 'completed')}
                                >
                                  <Check weight="bold" className="size-3 text-status-success" />
                                  Complete
                                </Button>
                              )}
                              {booking.status !== 'cancelled' && booking.status !== 'completed' && (
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  onClick={() => handleStatusChange(booking.id, 'cancelled')}
                                >
                                  <X weight="bold" className="size-3 text-status-warning" />
                                  {booking.status === 'pending' ? 'Reject' : 'Cancel'}
                                </Button>
                              )}
                              <Button
                                size="icon-xs"
                                variant="ghost"
                                onClick={() => handleDelete(booking.id)}
                                aria-label="Delete booking"
                                className="text-text-muted hover:text-status-error hover:bg-status-error/10"
                              >
                                <Trash weight="bold" className="size-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Artist</TableHead>
                    <TableHead>Room</TableHead>
                    <TableHead>Schedule</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Status</TableHead>
                    {isStaff && <TableHead className="text-right">Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredBookings.map((booking) => {
                    const start = new Date(booking.start_time)
                    const end = new Date(booking.end_time)
                    const diffHours = (
                      (end.getTime() - start.getTime()) /
                      (1000 * 60 * 60)
                    ).toFixed(1)

                    return (
                      <TableRow key={booking.id}>
                        <TableCell>
                          <p className="font-semibold text-text-primary">
                            {booking.artists?.name || 'Unnamed Artist'}
                          </p>
                          {booking.notes && (
                            <p className="mt-0.5 max-w-[220px] truncate text-[11px] text-text-muted">
                              {booking.notes}
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="text-text-secondary">
                          {booking.rooms?.name || 'Room Space'}
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-medium text-text-primary">
                            {start.toLocaleDateString('en-IN', {
                              timeZone: studioTimezone,
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-text-muted tabular-nums">
                            {formatUtcIsoInStudioZone(booking.start_time, studioTimezone).time} –{' '}
                            {formatUtcIsoInStudioZone(booking.end_time, studioTimezone).time}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-text-secondary tabular-nums">
                          {diffHours} hrs
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={booking.status} />
                        </TableCell>
                        {isStaff && (
                          <TableCell className="text-right">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              <Button
                                size="xs"
                                variant="ghost"
                                onClick={() => openEditModal(booking)}
                              >
                                Edit
                              </Button>
                              {booking.status === 'pending' && (
                                <Button
                                  size="xs"
                                  variant="secondary"
                                  onClick={() => handleStatusChange(booking.id, 'confirmed')}
                                >
                                  Confirm
                                </Button>
                              )}
                              {booking.status === 'confirmed' && (
                                <Button
                                  size="xs"
                                  variant="secondary"
                                  onClick={() => handleStatusChange(booking.id, 'in_progress')}
                                >
                                  Start
                                </Button>
                              )}
                              {booking.status === 'in_progress' && (
                                <Button
                                  size="xs"
                                  variant="secondary"
                                  onClick={() => handleStatusChange(booking.id, 'completed')}
                                >
                                  Complete
                                </Button>
                              )}
                              {booking.status !== 'cancelled' && booking.status !== 'completed' && (
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  onClick={() => handleStatusChange(booking.id, 'cancelled')}
                                >
                                  {booking.status === 'pending' ? 'Reject' : 'Cancel'}
                                </Button>
                              )}
                              <Button
                                size="icon-xs"
                                variant="ghost"
                                onClick={() => handleDelete(booking.id)}
                                aria-label="Delete booking"
                                className="text-text-muted hover:text-status-error hover:bg-status-error/10"
                              >
                                <Trash weight="bold" className="size-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </Card>
          )}
        </div>
      )}

      {/* Spacious Accessible Booking Dialog */}
      <Dialog
        open={isModalOpen}
        onOpenChange={(open) => {
          if (!open) closeModal()
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingBooking ? 'Edit & Reschedule Booking' : 'Schedule Studio Booking'}
            </DialogTitle>
            <DialogDescription>
              Times are evaluated in {studioTimezone} ({String(openingHour).padStart(2, '0')}:00–
              {String(closingHour).padStart(2, '0')}:00 studio hours).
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
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="booking-room" required>
                  Studio Room
                </FieldLabel>
                <FormSelect
                  id="booking-room"
                  name="room_id"
                  required
                  value={selectedRoomId}
                  onChange={(e) => setSelectedRoomId(e.target.value)}
                  disabled={rooms.length === 0}
                >
                  <option value="">
                    {rooms.length === 0 ? 'No rooms available' : 'Select a room...'}
                  </option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} {r.hourly_rate ? `(₹${r.hourly_rate}/hr)` : ''}
                    </option>
                  ))}
                </FormSelect>
              </div>

              <div>
                <FieldLabel htmlFor="booking-artist" required>
                  Artist / Client
                </FieldLabel>
                <FormSelect
                  id="booking-artist"
                  name="artist_id"
                  required
                  value={selectedArtistId}
                  onChange={(e) => setSelectedArtistId(e.target.value)}
                >
                  <option value="">Select an artist...</option>
                  {artists.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.genre || 'General'})
                    </option>
                  ))}
                </FormSelect>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="booking-date" required>
                  Session Date
                </FieldLabel>
                <Input
                  id="booking-date"
                  name="date"
                  type="date"
                  required
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel htmlFor="booking-time" required>
                  Start Time
                </FieldLabel>
                <Input
                  id="booking-time"
                  name="start_time"
                  type="time"
                  required
                  value={selectedStartTime}
                  onChange={(e) => setSelectedStartTime(e.target.value)}
                />
              </div>
            </div>

            {selectedRoomId && (
              <div className="rounded-lg border border-border-subtle bg-bg-surface/60 px-3 py-2 text-[11px]">
                <span className="font-semibold text-text-secondary">
                  Room Availability ({selectedDate}):{' '}
                </span>
                {busySlotsForSelectedRoom.length === 0 ? (
                  <span className="text-status-success">Open all day within studio hours</span>
                ) : (
                  <span className="text-status-warning font-mono">
                    Busy:{' '}
                    {busySlotsForSelectedRoom
                      .map((s) => `${s.startTime}–${s.endTime} (${s.label})`)
                      .join(', ')}
                  </span>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="booking-duration" required>
                  Duration
                </FieldLabel>
                <div className="space-y-2">
                  <FormSelect
                    id="booking-duration"
                    name="duration"
                    value={selectedDuration}
                    onChange={(e) => setSelectedDuration(parseFloat(e.target.value) || 2)}
                  >
                    <option value="1">1 hour</option>
                    <option value="2">2 hours</option>
                    <option value="3">3 hours</option>
                    <option value="4">4 hours</option>
                    <option value="6">6 hours</option>
                    <option value="8">8 hours (Full day)</option>
                  </FormSelect>
                  <div className="flex flex-wrap gap-1">
                    {DURATION_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => setSelectedDuration(preset.value)}
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium transition-colors cursor-pointer ${
                          selectedDuration === preset.value
                            ? 'border-accent-500/40 bg-accent-600/15 text-accent-400'
                            : 'border-border-subtle bg-bg-surface text-text-muted hover:text-text-primary'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <FieldLabel htmlFor="booking-status">Status</FieldLabel>
                <FormSelect
                  id="booking-status"
                  name="status"
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value as BookingStatus)}
                >
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  {editingBooking && <option value="in_progress">In Progress</option>}
                  {editingBooking && <option value="completed">Completed</option>}
                  {editingBooking && <option value="cancelled">Cancelled</option>}
                </FormSelect>
              </div>
            </div>

            {/* Live Cost Estimate Breakdown */}
            <div className="rounded-xl border border-border-default bg-bg-surface/80 p-4">
              <div className="flex items-center justify-between border-b border-border-subtle pb-2">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                  <CurrencyInr weight="bold" className="size-3.5 text-accent-400" />
                  Estimated Session Cost
                </span>
                {selectedRoom && estimatedCost !== null && (
                  <Badge variant="gold">Live Estimate</Badge>
                )}
              </div>

              {selectedRoom && estimatedCost !== null ? (
                <div className="mt-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-text-secondary">
                    <span>Room</span>
                    <span className="font-medium text-text-primary">{selectedRoom.name}</span>
                  </div>
                  <div className="flex items-center justify-between text-text-secondary">
                    <span>Rate</span>
                    <span className="font-mono text-text-primary tabular-nums">
                      {formatCurrencyINR(Number(selectedRoom.hourly_rate))}/hr
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-text-secondary">
                    <span>Duration</span>
                    <span className="font-mono text-text-primary tabular-nums">
                      {selectedDuration} {selectedDuration === 1 ? 'hr' : 'hrs'}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-border-subtle pt-2.5">
                    <span className="font-semibold text-text-primary">Estimated Total</span>
                    <span className="font-mono text-base font-bold text-accent-400 tabular-nums">
                      {formatCurrencyINR(estimatedCost)}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-center text-xs text-text-muted">
                  {rooms.length === 0
                    ? 'Provision studio rooms first to estimate booking cost.'
                    : 'Select a studio room and duration above to calculate cost.'}
                </p>
              )}
            </div>

            <div>
              <FieldLabel htmlFor="booking-notes">Session Notes</FieldLabel>
              <Textarea
                id="booking-notes"
                name="notes"
                rows={2}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="e.g. Lead vocal tracking with U87, producer requested SSL preamps"
                className="min-h-[68px]"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="secondary" onClick={closeModal}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending || artists.length === 0}>
                {isPending
                  ? editingBooking
                    ? 'Saving...'
                    : 'Scheduling...'
                  : editingBooking
                    ? 'Save Changes'
                    : 'Schedule Booking'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pendingDeleteId !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteId(null)
        }}
        title="Cancel and remove booking?"
        description="This permanently removes the session booking from the studio schedule."
        confirmLabel="Remove Booking"
        isPending={isPending}
        onConfirm={confirmDeleteBooking}
      />
    </FadeIn>
  )
}
