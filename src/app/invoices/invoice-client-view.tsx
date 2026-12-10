'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import {
  ArrowCounterClockwise,
  CheckCircle,
  CurrencyInr,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Printer,
  Prohibit,
  Receipt,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { EmptyState } from '@/components/shared/empty-state'
import { KPICard } from '@/components/shared/kpi-card'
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type {
  Database,
  InvoiceStatus,
  PaymentMethod,
  UserRole,
} from '@/lib/supabase/database.types'
import {
  createInvoiceAction,
  deleteInvoiceAction,
  recordManualPaymentAction,
  updateInvoiceAction,
  updateInvoiceStatusAction,
  type InvoiceActionState,
} from './actions'
import { canDeleteInvoiceStatus, computeInvoiceBalance } from '@/lib/billing/invoice-state'

type InvoiceRow = Database['public']['Tables']['invoices']['Row']
type ArtistRow = Database['public']['Tables']['artists']['Row']
type BookingRow = Database['public']['Tables']['bookings']['Row']
type RoomRow = Database['public']['Tables']['rooms']['Row']
type PaymentRow = Database['public']['Tables']['payments']['Row']

export interface EnrichedInvoice extends InvoiceRow {
  artist?: ArtistRow | null
  booking?: BookingRow | null
  payments?: PaymentRow[]
}

interface InvoiceClientViewProps {
  invoices: EnrichedInvoice[]
  artists: ArtistRow[]
  bookings: BookingRow[]
  rooms: RoomRow[]
  isConfigured: boolean
  userRole?: UserRole
  studioName?: string
}

const STATUS_TABS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All Invoices' },
  { value: 'unpaid', label: 'Unpaid / Due' },
  { value: 'partially_paid', label: 'Partially Paid' },
  { value: 'paid', label: 'Paid' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'cancelled', label: 'Cancelled' },
]

export default function InvoiceClientView({
  invoices,
  artists,
  bookings,
  rooms,
  isConfigured,
  userRole,
  studioName = 'SmartStudio AI',
}: InvoiceClientViewProps) {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingInvoice, setEditingInvoice] = useState<EnrichedInvoice | null>(null)
  const [paymentModalInvoice, setPaymentModalInvoice] = useState<EnrichedInvoice | null>(null)
  const [receiptInvoice, setReceiptInvoice] = useState<EnrichedInvoice | null>(null)
  const [paymentAmountInput, setPaymentAmountInput] = useState('')
  const [paymentMethodInput, setPaymentMethodInput] = useState<PaymentMethod>('upi')
  const [paymentRefInput, setPaymentRefInput] = useState('')
  const [paymentNotesInput, setPaymentNotesInput] = useState('')
  const [paymentError, setPaymentError] = useState<string | null>(null)
  const [pendingRefundId, setPendingRefundId] = useState<string | null>(null)
  const [filterStatus, setFilterStatus] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [formState, setFormState] = useState<InvoiceActionState>({})
  const [selectedArtistId, setSelectedArtistId] = useState<string>('')
  const [selectedBookingId, setSelectedBookingId] = useState<string>('')
  const [suggestedAmount, setSuggestedAmount] = useState<string>('')
  const [dueDateInput, setDueDateInput] = useState<string>('')
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [defaultDueDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 7)
    return d.toISOString().split('T')[0]
  })
  const [isPending, startTransition] = useTransition()

  const canManageBilling = userRole === 'owner' || userRole === 'admin'

  // Revenue KPIs (real DB records only, INR)
  const totalBilled = invoices
    .filter((inv) => inv.status !== 'cancelled')
    .reduce((acc, inv) => acc + Number(inv.amount), 0)

  const totalPaid = invoices
    .filter((inv) => inv.status !== 'cancelled' && inv.status !== 'refunded')
    .reduce((acc, inv) => {
      const bal = computeInvoiceBalance(Number(inv.amount), Number(inv.amount_paid || 0))
      return acc + bal.paid
    }, 0)

  const totalPending = invoices
    .filter((inv) => inv.status === 'unpaid' || inv.status === 'partially_paid')
    .reduce((acc, inv) => {
      const bal = computeInvoiceBalance(Number(inv.amount), Number(inv.amount_paid || 0))
      return acc + bal.remaining
    }, 0)

  const unpaidCount = invoices.filter(
    (inv) => inv.status === 'unpaid' || inv.status === 'partially_paid'
  ).length
  const paidCount = invoices.filter((inv) => inv.status === 'paid').length

  const filteredInvoices = invoices.filter((inv) => {
    const matchesStatus = filterStatus === 'all' || inv.status === filterStatus
    const q = searchQuery.trim().toLowerCase()
    const matchesSearch =
      !q ||
      (inv.artist?.name || '').toLowerCase().includes(q) ||
      inv.id.toLowerCase().includes(q)
    return matchesStatus && matchesSearch
  })

  const openCreateModal = () => {
    setFormState({})
    setEditingInvoice(null)
    setSelectedArtistId(artists[0]?.id || '')
    setSelectedBookingId('')
    setSuggestedAmount('')
    setDueDateInput(defaultDueDate)
    setIsModalOpen(true)
  }

  const openEditModal = (inv: EnrichedInvoice) => {
    setFormState({})
    setEditingInvoice(inv)
    setSelectedArtistId(inv.artist_id)
    setSelectedBookingId(inv.booking_id || '')
    setSuggestedAmount(String(inv.amount))
    setDueDateInput(inv.due_date ? inv.due_date.split('T')[0] : '')
    setIsModalOpen(true)
  }

  const closeModal = () => {
    setIsModalOpen(false)
    setEditingInvoice(null)
    setFormState({})
  }

  const openPaymentModal = (inv: EnrichedInvoice) => {
    const bal = computeInvoiceBalance(Number(inv.amount), Number(inv.amount_paid || 0))
    setPaymentError(null)
    setPaymentAmountInput(String(bal.remaining))
    setPaymentMethodInput('upi')
    setPaymentRefInput('')
    setPaymentNotesInput('')
    setPaymentModalInvoice(inv)
  }

  const handleRecordPayment = (formData: FormData) => {
    if (!paymentModalInvoice) return
    setPaymentError(null)
    startTransition(async () => {
      const res = await recordManualPaymentAction(paymentModalInvoice.id, formData)
      if (res.error) {
        setPaymentError(res.error)
        toast.error(res.error)
      } else {
        setPaymentModalInvoice(null)
        toast.success('Payment recorded to ledger')
      }
    })
  }

  const handleBookingSelect = (bookingId: string) => {
    setSelectedBookingId(bookingId)
    if (!bookingId) return

    const booking = bookings.find((b) => b.id === bookingId)
    if (booking) {
      if (booking.artist_id) setSelectedArtistId(booking.artist_id)
      const room = rooms.find((r) => r.id === booking.room_id)
      if (room && room.hourly_rate) {
        const start = new Date(booking.start_time).getTime()
        const end = new Date(booking.end_time).getTime()
        const hours = Math.max(1, Math.round((end - start) / (1000 * 60 * 60)))
        setSuggestedAmount((room.hourly_rate * hours).toString())
      }
    }
  }

  const handleSubmit = (formData: FormData) => {
    startTransition(async () => {
      const res = editingInvoice
        ? await updateInvoiceAction(editingInvoice.id, formData)
        : await createInvoiceAction({}, formData)
      if (res.error) {
        setFormState(res)
        toast.error(res.error)
      } else {
        closeModal()
        toast.success(editingInvoice ? 'Invoice updated' : 'Invoice created')
      }
    })
  }

  const handleUpdateStatus = (invoiceId: string, status: InvoiceStatus) => {
    startTransition(async () => {
      const res = await updateInvoiceStatusAction(invoiceId, status)
      if (res.error) {
        toast.error(res.error)
      } else {
        toast.success(`Invoice marked ${status.replace('_', ' ')}`)
      }
    })
  }

  const confirmRefundInvoice = () => {
    if (!pendingRefundId) return
    const targetId = pendingRefundId
    startTransition(async () => {
      const res = await updateInvoiceStatusAction(targetId, 'refunded')
      setPendingRefundId(null)
      if (res.error) {
        toast.error(res.error)
      } else {
        toast.success('Invoice marked refunded')
      }
    })
  }

  const confirmDeleteInvoice = () => {
    if (!pendingDeleteId) return
    const targetId = pendingDeleteId
    startTransition(async () => {
      const res = await deleteInvoiceAction(targetId)
      setPendingDeleteId(null)
      if (res.error) {
        toast.error(res.error)
      } else {
        toast.success('Invoice deleted')
      }
    })
  }

  return (
    <div className="space-y-6">
      {!isConfigured && (
        <Card className="border-status-warning/40 bg-status-warning/10">
          <CardContent className="flex items-start gap-3 p-4">
            <WarningCircle weight="fill" className="mt-0.5 size-5 shrink-0 text-status-warning" />
            <div>
              <p className="text-sm font-semibold text-status-warning">
                Supabase Environment Unconfigured
              </p>
              <p className="mt-0.5 text-xs text-text-secondary">
                Supply credentials in <code className="font-mono text-accent-400">.env.local</code>{' '}
                to manage billing records.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <PageHeader
        title="Invoices & Billing"
        badge={
          <Badge variant="gold" className="font-mono">
            {invoices.length} {invoices.length === 1 ? 'Invoice' : 'Invoices'}
          </Badge>
        }
        description="Manage recording session billings, outstanding client receipts, and INR ledger history."
        actions={
          canManageBilling && isConfigured ? (
            <Button onClick={openCreateModal}>
              <Plus weight="bold" className="size-4" />
              Create Invoice
            </Button>
          ) : undefined
        }
      />

      {/* Financial Summary Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <KPICard
          label="Total Billed (Active)"
          value={totalBilled}
          prefix="₹"
          iconName="currency"
          subtitle="Excludes cancelled invoices"
        />
        <KPICard
          label="Collected Revenue"
          value={totalPaid}
          prefix="₹"
          iconName="chart"
          accent="success"
          subtitle={`${paidCount} settled ${paidCount === 1 ? 'invoice' : 'invoices'}`}
        />
        <KPICard
          label="Pending / Due"
          value={totalPending}
          prefix="₹"
          iconName="clock"
          accent={totalPending > 0 ? 'gold' : 'default'}
          subtitle={`${unpaidCount} awaiting settlement`}
        />
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs value={filterStatus} onValueChange={setFilterStatus}>
          <TabsList className="flex h-auto flex-wrap gap-1">
            {STATUS_TABS.map((t) => {
              const count =
                t.value === 'all'
                  ? invoices.length
                  : invoices.filter((i) => i.status === t.value).length
              return (
                <TabsTrigger key={t.value} value={t.value} className="gap-1.5 px-2.5 py-1 text-xs">
                  <span>{t.label}</span>
                  <span className="font-mono text-[10px] text-text-muted">{count}</span>
                </TabsTrigger>
              )
            })}
          </TabsList>
        </Tabs>

        <div className="relative w-full lg:w-72">
          <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
          <Input
            type="text"
            placeholder="Search artist or invoice ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {/* Ledger Table */}
      {filteredInvoices.length === 0 ? (
        <EmptyState
          icon={<Receipt weight="duotone" className="size-6 text-accent-400" />}
          title={invoices.length === 0 ? 'No invoices generated yet' : 'No matching invoices'}
          description={
            invoices.length === 0
              ? 'Create your first studio invoice linked to an artist and recording booking.'
              : 'Adjust the status filter or search query to inspect other billing entries.'
          }
          action={
            canManageBilling && isConfigured && invoices.length === 0 ? (
              <Button onClick={openCreateModal}>
                <Plus weight="bold" className="size-4" />
                Create First Invoice
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice</TableHead>
                <TableHead>Artist & Session</TableHead>
                <TableHead className="text-right">Amount (INR)</TableHead>
                <TableHead>Due Date</TableHead>
                <TableHead>Status</TableHead>
                {canManageBilling && isConfigured && (
                  <TableHead className="text-right">Actions</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredInvoices.map((inv) => {
                const issuedDate = inv.created_at
                  ? new Date(inv.created_at).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })
                  : '—'
                const dueDate = inv.due_date
                  ? new Date(inv.due_date).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })
                  : 'Upon receipt'

                return (
                  <TableRow key={inv.id}>
                    <TableCell>
                      <p className="font-mono text-xs font-semibold text-text-primary">
                        #{inv.id.slice(0, 8).toUpperCase()}
                      </p>
                      <p className="mt-0.5 text-[11px] text-text-muted">Issued {issuedDate}</p>
                    </TableCell>
                    <TableCell>
                      <p className="font-medium text-text-primary">
                        {inv.artist?.name || 'Studio Artist'}
                      </p>
                      {inv.booking ? (
                        <p className="mt-0.5 text-xs text-text-muted">
                          Linked session:{' '}
                          {new Date(inv.booking.start_time).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                          })}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-xs text-text-muted">Manual invoice</p>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <span className="font-mono text-sm font-semibold tabular-nums text-text-primary">
                        ₹{Number(inv.amount).toLocaleString('en-IN')}
                      </span>
                      {(() => {
                        const bal = computeInvoiceBalance(
                          Number(inv.amount),
                          Number(inv.amount_paid || 0)
                        )
                        if (inv.status === 'partially_paid') {
                          return (
                            <p className="mt-0.5 font-mono text-[10px] text-accent-400 tabular-nums">
                              Paid ₹{bal.paid.toLocaleString('en-IN')} · Due ₹
                              {bal.remaining.toLocaleString('en-IN')}
                            </p>
                          )
                        }
                        return null
                      })()}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-text-secondary">
                      {dueDate}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={inv.status || 'unpaid'} />
                    </TableCell>
                    {canManageBilling && isConfigured && (
                      <TableCell className="text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {(inv.status === 'unpaid' || inv.status === 'partially_paid') && (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                disabled={isPending}
                                onClick={() => openPaymentModal(inv)}
                                className="border-status-success/30 text-status-success hover:bg-status-success/10"
                              >
                                <CurrencyInr className="size-3.5" />
                                Record Payment
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                disabled={isPending}
                                onClick={() => openEditModal(inv)}
                              >
                                <PencilSimple className="size-3.5" />
                                Edit
                              </Button>
                            </>
                          )}
                          {inv.status === 'unpaid' && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              disabled={isPending}
                              onClick={() => handleUpdateStatus(inv.id, 'cancelled')}
                            >
                              <Prohibit className="size-3.5 text-status-warning" />
                              Void
                            </Button>
                          )}
                          {inv.status === 'paid' && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              disabled={isPending}
                              onClick={() => setPendingRefundId(inv.id)}
                            >
                              <ArrowCounterClockwise className="size-3.5 text-status-warning" />
                              Refund
                            </Button>
                          )}
                          {((inv.payments?.length ?? 0) > 0 ||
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
                          {canDeleteInvoiceStatus(inv.status) && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              aria-label={`Delete invoice ${inv.id.slice(0, 8)}`}
                              disabled={isPending}
                              onClick={() => setPendingDeleteId(inv.id)}
                              className="text-text-muted hover:text-status-error"
                            >
                              <Trash className="size-4" />
                            </Button>
                          )}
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

      {/* Create Invoice Base UI Dialog */}
      <Dialog
        open={isModalOpen}
        onOpenChange={(open) => {
          if (!open) closeModal()
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingInvoice
                ? `Edit Invoice #${editingInvoice.id.slice(0, 8).toUpperCase()}`
                : 'Create Studio Invoice'}
            </DialogTitle>
            <DialogDescription>
              {editingInvoice
                ? 'Update the invoice amount or due date for this open invoice.'
                : 'Link a recording booking to calculate room charges automatically, or enter a custom INR amount.'}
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
              handleSubmit(new FormData(e.currentTarget))
            }}
            className="mt-4 space-y-4"
          >
            {!editingInvoice && (
              <>
                <div>
                  <FieldLabel htmlFor="inv-booking">Link Studio Booking (Optional)</FieldLabel>
                  <FormSelect
                    id="inv-booking"
                    name="booking_id"
                    value={selectedBookingId}
                    onChange={(e) => handleBookingSelect(e.target.value)}
                  >
                    <option value="">Manual invoice (no session link)</option>
                    {bookings.map((bk) => {
                      const artist = artists.find((a) => a.id === bk.artist_id)
                      const room = rooms.find((r) => r.id === bk.room_id)
                      const dateLabel = new Date(bk.start_time).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                      })
                      return (
                        <option key={bk.id} value={bk.id}>
                          {dateLabel} · {artist?.name || 'Artist'} ({room?.name || 'Room'})
                        </option>
                      )
                    })}
                  </FormSelect>
                </div>

                <div>
                  <FieldLabel htmlFor="inv-artist" required>
                    Artist
                  </FieldLabel>
                  <FormSelect
                    id="inv-artist"
                    name="artist_id"
                    required
                    value={selectedArtistId}
                    onChange={(e) => setSelectedArtistId(e.target.value)}
                  >
                    {artists.map((artist) => (
                      <option key={artist.id} value={artist.id}>
                        {artist.name}
                      </option>
                    ))}
                  </FormSelect>
                </div>
              </>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="inv-amount" required>
                  Amount (INR)
                </FieldLabel>
                <Input
                  id="inv-amount"
                  name="amount"
                  type="number"
                  step="1"
                  min="1"
                  required
                  value={suggestedAmount}
                  onChange={(e) => setSuggestedAmount(e.target.value)}
                  placeholder="e.g. 12000"
                  className="font-mono"
                />
              </div>

              {!editingInvoice && (
                <div>
                  <FieldLabel htmlFor="inv-status">Initial Status</FieldLabel>
                  <FormSelect id="inv-status" name="status" defaultValue="unpaid">
                    <option value="unpaid">Unpaid / Due</option>
                    <option value="paid">Paid in Full</option>
                  </FormSelect>
                </div>
              )}
            </div>

            <div>
              <FieldLabel htmlFor="inv-due-date">Due Date</FieldLabel>
              <Input
                id="inv-due-date"
                type="date"
                name="due_date"
                value={dueDateInput}
                onChange={(e) => setDueDateInput(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeModal}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending
                  ? editingInvoice
                    ? 'Saving...'
                    : 'Generating...'
                  : editingInvoice
                    ? 'Save Changes'
                    : 'Create Invoice'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Record Manual Payment Dialog */}
      <Dialog
        open={paymentModalInvoice !== null}
        onOpenChange={(open) => {
          if (!open) setPaymentModalInvoice(null)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Payment</DialogTitle>
            <DialogDescription>
              {paymentModalInvoice
                ? `Invoice #${paymentModalInvoice.id.slice(0, 8).toUpperCase()} for ${paymentModalInvoice.artist?.name || 'Artist'}`
                : ''}
            </DialogDescription>
          </DialogHeader>

          {paymentError && (
            <div className="mt-3 rounded-lg border border-status-error/30 bg-status-error/10 p-3 text-xs text-status-error">
              {paymentError}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault()
              handleRecordPayment(new FormData(e.currentTarget))
            }}
            className="mt-4 space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="pay-amount" required>
                  Payment Amount (INR)
                </FieldLabel>
                <Input
                  id="pay-amount"
                  name="amount"
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={paymentAmountInput}
                  onChange={(e) => setPaymentAmountInput(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div>
                <FieldLabel htmlFor="pay-method" required>
                  Method
                </FieldLabel>
                <FormSelect
                  id="pay-method"
                  name="method"
                  value={paymentMethodInput}
                  onChange={(e) => setPaymentMethodInput(e.target.value as PaymentMethod)}
                >
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank Transfer / NEFT</option>
                  <option value="cash">Cash</option>
                </FormSelect>
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="pay-ref">Transaction / UTR Reference</FieldLabel>
              <Input
                id="pay-ref"
                name="reference"
                value={paymentRefInput}
                onChange={(e) => setPaymentRefInput(e.target.value)}
                placeholder="e.g. UTR 4129088123"
              />
            </div>

            <div>
              <FieldLabel htmlFor="pay-notes">Notes</FieldLabel>
              <Input
                id="pay-notes"
                name="notes"
                value={paymentNotesInput}
                onChange={(e) => setPaymentNotesInput(e.target.value)}
                placeholder="Optional receipt notes"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPaymentModalInvoice(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                <CheckCircle className="size-4" />
                {isPending ? 'Recording...' : 'Record Payment'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Printable Receipt & Payment History Dialog */}
      <Dialog
        open={receiptInvoice !== null}
        onOpenChange={(open) => {
          if (!open) setReceiptInvoice(null)
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Payment Receipt & Ledger History</DialogTitle>
            <DialogDescription>
              {studioName} · Invoice #{receiptInvoice?.id.slice(0, 8).toUpperCase()}
            </DialogDescription>
          </DialogHeader>

          {receiptInvoice && (
            <div className="mt-3 space-y-4 text-xs">
              <div className="rounded-xl border border-border-default bg-bg-surface p-4 space-y-2">
                <div className="flex justify-between">
                  <span className="text-text-muted">Artist / Client</span>
                  <span className="font-semibold text-text-primary">
                    {receiptInvoice.artist?.name || 'Studio Artist'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Invoice Total</span>
                  <span className="font-mono font-semibold text-text-primary">
                    ₹{Number(receiptInvoice.amount).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Amount Collected</span>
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

              <div className="space-y-2">
                <p className="font-semibold uppercase tracking-wider text-text-tertiary text-[11px]">
                  Recorded Payments
                </p>
                {(receiptInvoice.payments?.length ?? 0) === 0 ? (
                  <p className="text-text-muted italic">
                    Settled directly on invoice without separate line-item payment entries.
                  </p>
                ) : (
                  <div className="divide-y divide-border-subtle rounded-xl border border-border-subtle">
                    {receiptInvoice.payments?.map((p) => (
                      <div key={p.id} className="flex items-center justify-between p-3">
                        <div>
                          <p className="font-medium uppercase text-text-primary">
                            {p.method.replace('_', ' ')} ({p.provider})
                          </p>
                          <p className="font-mono text-[10px] text-text-muted">
                            {new Date(p.paid_at).toLocaleString('en-IN')}
                            {p.reference ? ` · Ref: ${p.reference}` : ''}
                            {p.provider_payment_id ? ` · ${p.provider_payment_id}` : ''}
                          </p>
                        </div>
                        <span className="font-mono font-semibold text-status-success">
                          ₹{Number(p.amount).toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setReceiptInvoice(null)}>
                  Close
                </Button>
                <Button type="button" onClick={() => window.print()}>
                  <Printer className="size-4" />
                  Print Receipt
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pendingRefundId !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRefundId(null)
        }}
        title="Issue refund for this invoice?"
        description="This marks the settled invoice as refunded in the financial ledger. This action is audited."
        confirmLabel="Confirm Refund"
        isPending={isPending}
        onConfirm={confirmRefundInvoice}
      />

      <ConfirmDialog
        open={pendingDeleteId !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteId(null)
        }}
        title="Delete invoice?"
        description="This permanently removes this unpaid or cancelled billing record."
        confirmLabel="Delete Invoice"
        isPending={isPending}
        onConfirm={confirmDeleteInvoice}
      />
    </div>
  )
}
