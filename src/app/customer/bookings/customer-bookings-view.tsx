'use client'

import { useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'
import {
  CalendarBlank,
  Clock,
  PencilSimple,
  Plus,
  X,
} from '@phosphor-icons/react'
import { EmptyState } from '@/components/shared/empty-state'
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  cancelCustomerBookingAction,
  requestSessionAction,
  rescheduleCustomerBookingAction,
  type CustomerActionState,
} from '../actions'
import type { BookingWithRoom, RoomRow } from '@/lib/customer/portal-data'
import {
  DEFAULT_STUDIO_TIMEZONE,
  formatUtcIsoInStudioZone,
  getBusyRoomSlotsForDate,
} from '@/lib/bookings/schedule'

interface CustomerBookingsViewProps {
  bookings: BookingWithRoom[]
  busyBookings: Array<{
    id: string
    room_id: string
    start_time: string
    end_time: string
    status: string
  }>
  rooms: RoomRow[]
  studioTimezone: string
  openingHour: number
  closingHour: number
  canSubmitCustomerBooking?: boolean
  bookingRestrictionReason?: string
}

export default function CustomerBookingsView({
  bookings,
  busyBookings,
  rooms,
  studioTimezone = DEFAULT_STUDIO_TIMEZONE,
  openingHour = 8,
  closingHour = 23,
  canSubmitCustomerBooking = true,
  bookingRestrictionReason,
}: CustomerBookingsViewProps) {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [reschedulingBooking, setReschedulingBooking] = useState<BookingWithRoom | null>(null)
  const [selectedRoomId, setSelectedRoomId] = useState(rooms[0]?.id || '')
  const [selectedDate, setSelectedDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    return formatUtcIsoInStudioZone(d.toISOString(), studioTimezone).date
  })
  const [selectedTime, setSelectedTime] = useState('14:00')
  const [selectedDuration, setSelectedDuration] = useState('2')
  const [formState, setFormState] = useState<CustomerActionState>({})
  const [nowMs] = useState(() => Date.now())
  const [isPending, startTransition] = useTransition()

  const busySlots = useMemo(() => {
    if (!selectedRoomId || !selectedDate) return []
    return getBusyRoomSlotsForDate(
      busyBookings.filter((b) => b.id !== reschedulingBooking?.id),
      selectedRoomId,
      selectedDate,
      studioTimezone
    )
  }, [busyBookings, selectedRoomId, selectedDate, studioTimezone, reschedulingBooking])

  const upcomingBookings = bookings.filter(
    (b) => b.status !== 'cancelled' && new Date(b.end_time).getTime() >= nowMs
  )
  const pastOrCancelledBookings = bookings.filter(
    (b) => b.status === 'cancelled' || new Date(b.end_time).getTime() < nowMs
  )

  const openNewRequest = (roomId?: string) => {
    setFormState({})
    setReschedulingBooking(null)
    setSelectedRoomId(roomId || rooms[0]?.id || '')
    setSelectedTime('14:00')
    setSelectedDuration('2')
    setIsModalOpen(true)
  }

  const openReschedule = (b: BookingWithRoom) => {
    const startParts = formatUtcIsoInStudioZone(b.start_time, studioTimezone)
    const durationHrs = Math.max(
      1,
      Math.round(
        (new Date(b.end_time).getTime() - new Date(b.start_time).getTime()) / (1000 * 60 * 60)
      )
    )
    setFormState({})
    setReschedulingBooking(b)
    setSelectedRoomId(b.room_id)
    setSelectedDate(startParts.date)
    setSelectedTime(startParts.time)
    setSelectedDuration(String(durationHrs))
    setIsModalOpen(true)
  }

  const handleSubmit = (formData: FormData) => {
    startTransition(async () => {
      const res = reschedulingBooking
        ? await rescheduleCustomerBookingAction(reschedulingBooking.id, formData)
        : await requestSessionAction({}, formData)
      if (res.error) {
        setFormState(res)
        toast.error(res.error)
      } else {
        setIsModalOpen(false)
        setReschedulingBooking(null)
        toast.success(
          reschedulingBooking
            ? 'Session rescheduled and sent for confirmation'
            : 'Session request submitted'
        )
      }
    })
  }

  const handleCancel = (bookingId: string) => {
    startTransition(async () => {
      const res = await cancelCustomerBookingAction(bookingId)
      if (res.error) toast.error(res.error)
      else toast.success('Booking cancelled')
    })
  }

  const renderBookingCard = (booking: BookingWithRoom) => {
    const startParts = formatUtcIsoInStudioZone(booking.start_time, studioTimezone)
    const endParts = formatUtcIsoInStudioZone(booking.end_time, studioTimezone)
    const durationHours = (
      (new Date(booking.end_time).getTime() - new Date(booking.start_time).getTime()) /
      (1000 * 60 * 60)
    ).toFixed(1)
    const isFuture = new Date(booking.start_time).getTime() > nowMs
    const canModify = isFuture && (booking.status === 'pending' || booking.status === 'confirmed')

    return (
      <Card key={booking.id}>
        <CardContent className="flex flex-col justify-between gap-4 p-5">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-text-primary">
                  {booking.rooms?.name || 'Recording Room'}
                </h3>
                <p className="mt-0.5 font-mono text-xs text-text-muted">{startParts.date}</p>
              </div>
              <StatusBadge status={booking.status} />
            </div>

            <div className="mt-3 space-y-2 text-xs text-text-secondary">
              <p className="flex items-center gap-1.5 font-mono">
                <Clock className="size-3.5 text-text-tertiary" />
                {startParts.time} — {endParts.time} ({durationHours}h · {studioTimezone})
              </p>
              {booking.notes && (
                <p className="rounded-lg border border-border-subtle bg-bg-surface p-2.5 text-[11px] text-text-muted">
                  {booking.notes}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-xs">
            <span className="font-mono font-semibold text-accent-400">
              {booking.rooms?.hourly_rate
                ? `Est. ₹${Math.round(
                    booking.rooms.hourly_rate * Number(durationHours)
                  ).toLocaleString('en-IN')}`
                : 'Rate upon review'}
            </span>
            {canModify && (
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={isPending}
                  onClick={() => openReschedule(booking)}
                >
                  <PencilSimple className="size-3" />
                  Reschedule
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={isPending}
                  onClick={() => handleCancel(booking.id)}
                  className="text-status-warning hover:bg-status-warning/10"
                >
                  <X className="size-3" />
                  Cancel
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Studio Bookings"
        description={`Browse recording rooms, inspect availability (${String(openingHour).padStart(
          2,
          '0'
        )}:00–${String(closingHour).padStart(2, '0')}:00 ${studioTimezone}), and manage sessions.`}
        actions={
          rooms.length > 0 && canSubmitCustomerBooking ? (
            <Button onClick={() => openNewRequest()}>
              <Plus weight="bold" className="size-4" />
              Request Session
            </Button>
          ) : undefined
        }
      />

      {!canSubmitCustomerBooking && bookingRestrictionReason && (
        <div className="rounded-xl border border-status-warning/35 bg-status-warning/10 p-4 text-xs text-status-warning">
          {bookingRestrictionReason}
        </div>
      )}

      {/* Available Rooms Strip */}
      {rooms.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {rooms.map((room) => (
            <Card key={room.id}>
              <CardContent className="flex h-full flex-col justify-between gap-3 p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-text-primary">{room.name}</h3>
                    <Badge variant="gold" className="font-mono text-[10px]">
                      {room.hourly_rate
                        ? `₹${Number(room.hourly_rate).toLocaleString('en-IN')}/hr`
                        : 'Custom'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-text-muted">
                    {room.description || 'Acoustically treated studio space'}
                  </p>
                </div>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => openNewRequest(room.id)}
                >
                  Check Availability & Book
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Upcoming & History Tabs */}
      <Tabs defaultValue="upcoming" className="space-y-4">
        <TabsList>
          <TabsTrigger value="upcoming">Upcoming ({upcomingBookings.length})</TabsTrigger>
          <TabsTrigger value="history">
            Past & Cancelled ({pastOrCancelledBookings.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="upcoming">
          {upcomingBookings.length === 0 ? (
            <EmptyState
              icon={<CalendarBlank weight="duotone" className="size-6 text-accent-400" />}
              title="No upcoming sessions"
              description="Request a studio session above to reserve recording time."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {upcomingBookings.map(renderBookingCard)}
            </div>
          )}
        </TabsContent>

        <TabsContent value="history">
          {pastOrCancelledBookings.length === 0 ? (
            <EmptyState
              icon={<CalendarBlank weight="duotone" className="size-6 text-accent-400" />}
              title="No past or cancelled sessions"
              description="Completed or cancelled sessions will appear here."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {pastOrCancelledBookings.map(renderBookingCard)}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Request / Reschedule Session Dialog */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {reschedulingBooking ? 'Reschedule Studio Session' : 'Request Studio Session'}
            </DialogTitle>
            <DialogDescription>
              Evaluated in {studioTimezone} ({String(openingHour).padStart(2, '0')}:00–
              {String(closingHour).padStart(2, '0')}:00). Overlapping room slots are blocked.
            </DialogDescription>
          </DialogHeader>

          {formState.error && (
            <div className="mt-3 rounded-lg border border-status-error/30 bg-status-error/10 p-3 text-xs text-status-error">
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
            <div>
              <FieldLabel htmlFor="cust-bk-room" required>
                Studio Room
              </FieldLabel>
              <FormSelect
                id="cust-bk-room"
                name="room_id"
                required
                value={selectedRoomId}
                onChange={(e) => setSelectedRoomId(e.target.value)}
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} {r.hourly_rate ? `(₹${r.hourly_rate}/hr)` : ''}
                  </option>
                ))}
              </FormSelect>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="cust-bk-date" required>
                  Date
                </FieldLabel>
                <Input
                  id="cust-bk-date"
                  name="date"
                  type="date"
                  required
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel htmlFor="cust-bk-time" required>
                  Start Time
                </FieldLabel>
                <Input
                  id="cust-bk-time"
                  name="start_time"
                  type="time"
                  required
                  value={selectedTime}
                  onChange={(e) => setSelectedTime(e.target.value)}
                />
              </div>
            </div>

            {selectedRoomId && (
              <div className="rounded-lg border border-border-subtle bg-bg-surface/70 px-3 py-2 text-[11px]">
                <span className="font-semibold text-text-secondary">
                  Availability ({selectedDate}):{' '}
                </span>
                {busySlots.length === 0 ? (
                  <span className="text-status-success">Open all day within studio hours</span>
                ) : (
                  <span className="font-mono text-status-warning">
                    Busy: {busySlots.map((s) => `${s.startTime}–${s.endTime}`).join(', ')}
                  </span>
                )}
              </div>
            )}

            <div>
              <FieldLabel htmlFor="cust-bk-duration">Duration</FieldLabel>
              <FormSelect
                id="cust-bk-duration"
                name="duration"
                value={selectedDuration}
                onChange={(e) => setSelectedDuration(e.target.value)}
              >
                <option value="1">1 Hour</option>
                <option value="2">2 Hours</option>
                <option value="3">3 Hours</option>
                <option value="4">4 Hours</option>
                <option value="6">6 Hours</option>
                <option value="8">8 Hours</option>
              </FormSelect>
            </div>

            {!reschedulingBooking && (
              <div>
                <FieldLabel htmlFor="cust-bk-notes">Session Goals & Notes</FieldLabel>
                <Textarea
                  id="cust-bk-notes"
                  name="notes"
                  rows={2}
                  placeholder="e.g. Vocal tracking or mix review"
                />
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>
                Close
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending
                  ? 'Saving...'
                  : reschedulingBooking
                    ? 'Save Reschedule'
                    : 'Submit Request'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
