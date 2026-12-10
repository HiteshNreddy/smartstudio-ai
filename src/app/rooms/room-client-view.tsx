'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import {
  Buildings,
  MicrophoneStage,
  PencilSimple,
  Plus,
  Sliders,
  Trash,
  Warning,
} from '@phosphor-icons/react'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { EmptyState } from '@/components/shared/empty-state'
import { KPICard } from '@/components/shared/kpi-card'
import { FadeIn, StaggerItem, StaggerList } from '@/components/shared/motion'
import { PageHeader } from '@/components/shared/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/input'
import { FieldLabel } from '@/components/ui/select'
import type { Database, UserRole } from '@/lib/supabase/database.types'
import {
  createRoomAction,
  updateRoomAction,
  deleteRoomAction,
  type RoomActionState,
} from './actions'
import { provisionDefaultRoomsAction } from '@/app/bookings/actions'

type RoomRow = Database['public']['Tables']['rooms']['Row']

interface RoomClientViewProps {
  rooms: RoomRow[]
  roomActivity?: Record<string, { sessions: number; hours: number }>
  isConfigured: boolean
  userRole?: UserRole
}

export default function RoomClientView({
  rooms,
  roomActivity = {},
  isConfigured,
  userRole,
}: RoomClientViewProps) {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingRoom, setEditingRoom] = useState<RoomRow | null>(null)
  const [formState, setFormState] = useState<RoomActionState>({})
  const [confirmState, setConfirmState] = useState<{
    title: string
    description: string
    confirmLabel: string
    variant: 'destructive' | 'default'
    onConfirm: () => void
  } | null>(null)
  const [isPending, startTransition] = useTransition()

  const canManageRooms = userRole === 'owner' || userRole === 'admin'

  const openCreateModal = () => {
    setEditingRoom(null)
    setFormState({})
    setIsModalOpen(true)
  }

  const openEditModal = (room: RoomRow) => {
    setEditingRoom(room)
    setFormState({})
    setIsModalOpen(true)
  }

  const closeModal = () => {
    setIsModalOpen(false)
    setEditingRoom(null)
    setFormState({})
  }

  const handleSubmit = (formData: FormData) => {
    startTransition(async () => {
      const res = editingRoom
        ? await updateRoomAction({}, formData)
        : await createRoomAction({}, formData)

      if (res.error) {
        setFormState(res)
        toast.error(res.error)
      } else {
        closeModal()
        toast.success(editingRoom ? 'Room updated' : 'Studio room added')
      }
    })
  }

  const handleDelete = (id: string, name: string) => {
    setConfirmState({
      title: `Remove room "${name}"?`,
      description:
        'Removing a studio room may impact existing or historical session bookings tied to this space.',
      confirmLabel: 'Remove Room',
      variant: 'destructive',
      onConfirm: () => {
        startTransition(async () => {
          const res = await deleteRoomAction(id)
          setConfirmState(null)
          if (res.error) {
            toast.error(res.error)
          } else {
            toast.success(`Removed room "${name}"`)
          }
        })
      },
    })
  }

  const handleProvisionDefault = () => {
    setConfirmState({
      title: 'Provision default studio rooms?',
      description:
        'This adds Studio A, Studio B, and Vocal Booth to your workspace so sessions can be scheduled immediately.',
      confirmLabel: 'Provision Rooms',
      variant: 'default',
      onConfirm: () => {
        startTransition(async () => {
          const res = await provisionDefaultRoomsAction()
          setConfirmState(null)
          if (res.error) {
            toast.error(res.error)
          } else {
            toast.success('Provisioned Studio A, Studio B, and Vocal Booth')
          }
        })
      },
    })
  }

  const totalSessions = Object.values(roomActivity).reduce((s, r) => s + r.sessions, 0)
  const totalBookedHours = Object.values(roomActivity).reduce((s, r) => s + r.hours, 0)

  return (
    <FadeIn className="space-y-6">
      <PageHeader
        title="Studio Rooms & Facilities"
        description="Manage recording rooms, acoustic specifications, and hourly pricing."
        actions={
          canManageRooms && isConfigured ? (
            <>
              {rooms.length === 0 && (
                <Button
                  variant="secondary"
                  onClick={handleProvisionDefault}
                  disabled={isPending}
                >
                  Provision Default Rooms
                </Button>
              )}
              <Button onClick={openCreateModal}>
                <Plus weight="bold" className="size-4" />
                Add Room
              </Button>
            </>
          ) : undefined
        }
      />

      {!isConfigured && (
        <div className="flex items-center gap-3 rounded-xl border border-status-warning/35 bg-status-warning/10 p-4 text-xs text-status-warning">
          <Warning weight="duotone" className="size-5 shrink-0" />
          <span>Supabase is not configured. Configure credentials in .env.local to manage studio rooms.</span>
        </div>
      )}

      {rooms.length > 0 && (
        <StaggerList className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StaggerItem>
            <KPICard
              label="Active Studio Rooms"
              value={rooms.length}
              subtitle="Bookable acoustic spaces"
              iconName="rooms"
            />
          </StaggerItem>
          <StaggerItem>
            <KPICard
              label="Scheduled Sessions"
              value={totalSessions}
              subtitle="Non-cancelled room bookings"
              iconName="calendar"
              accent="gold"
            />
          </StaggerItem>
          <StaggerItem>
            <KPICard
              label="Total Booked Hours"
              value={Math.round(totalBookedHours * 10) / 10}
              suffix=" hrs"
              subtitle="Cumulative room activity"
              iconName="clock"
            />
          </StaggerItem>
        </StaggerList>
      )}

      {rooms.length === 0 ? (
        <EmptyState
          icon={<Buildings weight="duotone" className="size-6" />}
          title="No Studio Rooms Registered"
          description="Get started by adding your acoustic live rooms, control rooms, or vocal booths with hourly pricing."
          action={
            canManageRooms ? (
              <div className="flex flex-wrap justify-center gap-2.5">
                <Button variant="secondary" onClick={handleProvisionDefault} disabled={isPending}>
                  Provision Default 3 Rooms
                </Button>
                <Button onClick={openCreateModal}>
                  <Plus weight="bold" className="size-3.5" />
                  Create Room
                </Button>
              </div>
            ) : undefined
          }
        />
      ) : (
        <StaggerList className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rooms.map((room) => {
            const activity = roomActivity[room.id] || { sessions: 0, hours: 0 }
            return (
              <StaggerItem key={room.id}>
                <Card className="flex h-full flex-col justify-between transition-colors hover:border-accent-600/35">
                  <CardContent className="p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-accent-600/25 bg-accent-600/12 text-accent-400">
                          <MicrophoneStage weight="duotone" className="size-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-semibold text-text-primary">
                            {room.name}
                          </h3>
                          <p className="font-mono text-[11px] text-text-muted tabular-nums">
                            {activity.sessions} session{activity.sessions === 1 ? '' : 's'} ·{' '}
                            {activity.hours.toFixed(1)} hrs logged
                          </p>
                        </div>
                      </div>
                      <Badge variant="success">Available</Badge>
                    </div>

                    <div className="rounded-lg border border-border-subtle bg-bg-surface/60 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                        Acoustics &amp; Equipment Notes
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-text-secondary line-clamp-3">
                        {room.description || 'No equipment inventory or acoustic notes documented.'}
                      </p>
                    </div>

                    <div className="flex items-baseline justify-between pt-1">
                      <span className="text-xs text-text-muted">Hourly Booking Rate</span>
                      <span className="font-mono text-lg font-semibold text-accent-400 tabular-nums">
                        {room.hourly_rate
                          ? `₹${Number(room.hourly_rate).toLocaleString('en-IN')}/hr`
                          : 'Custom Rate'}
                      </span>
                    </div>
                  </CardContent>

                  {canManageRooms && (
                    <CardFooter className="px-5 py-3 bg-bg-surface/35">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="flex-1"
                        onClick={() => openEditModal(room)}
                      >
                        <PencilSimple weight="bold" className="size-3.5" />
                        Edit Room
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleDelete(room.id, room.name)}
                        aria-label={`Delete ${room.name}`}
                        className="text-text-muted hover:text-status-error hover:bg-status-error/10"
                      >
                        <Trash weight="bold" className="size-4" />
                      </Button>
                    </CardFooter>
                  )}
                </Card>
              </StaggerItem>
            )
          })}
        </StaggerList>
      )}

      {/* Accessible Base UI Dialog for Create / Edit Room */}
      <Dialog
        open={isModalOpen}
        onOpenChange={(open) => {
          if (!open) closeModal()
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg border border-accent-600/30 bg-accent-600/12 text-accent-400">
                <Sliders weight="duotone" className="size-4" />
              </div>
              <div>
                <DialogTitle>{editingRoom ? 'Edit Studio Room' : 'Add Studio Room'}</DialogTitle>
                <DialogDescription>
                  Configure acoustic space details and hourly INR booking rates.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {formState.error && (
            <div className="mt-4 rounded-lg border border-status-error/30 bg-status-error/10 p-3 text-xs text-status-error">
              {formState.error}
            </div>
          )}

          <form action={handleSubmit} className="mt-4 space-y-4">
            {editingRoom && <input type="hidden" name="id" value={editingRoom.id} />}
            <div>
              <FieldLabel htmlFor="room-name" required>
                Room Name
              </FieldLabel>
              <Input
                id="room-name"
                type="text"
                name="name"
                required
                defaultValue={editingRoom?.name || ''}
                placeholder="e.g. Studio A — Main Live Room"
              />
            </div>

            <div>
              <FieldLabel htmlFor="room-rate" required>
                Hourly Rate (₹ INR)
              </FieldLabel>
              <Input
                id="room-rate"
                type="number"
                name="hourly_rate"
                required
                min="0"
                step="1"
                defaultValue={editingRoom?.hourly_rate || ''}
                placeholder="e.g. 1500"
                className="font-mono tabular-nums"
              />
            </div>

            <div>
              <FieldLabel htmlFor="room-description">
                Equipment &amp; Acoustics Notes
              </FieldLabel>
              <Textarea
                id="room-description"
                name="description"
                rows={3}
                defaultValue={editingRoom?.description || ''}
                placeholder="e.g. 450 sq.ft live tracking floor with SSL console, Neumann mics, and drum isolation."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="secondary" onClick={closeModal}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Saving...' : editingRoom ? 'Update Room' : 'Create Room'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmState !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null)
        }}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        variant={confirmState?.variant}
        isPending={isPending}
        onConfirm={() => confirmState?.onConfirm()}
      />
    </FadeIn>
  )
}
