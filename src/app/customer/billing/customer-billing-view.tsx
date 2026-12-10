'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Printer, Receipt } from '@phosphor-icons/react'
import { EmptyState } from '@/components/shared/empty-state'
import { KPICard } from '@/components/shared/kpi-card'
import { PageHeader } from '@/components/shared/page-header'
import { StatusBadge } from '@/components/shared/status-badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { computeInvoiceBalance } from '@/lib/billing/invoice-state'
import type { InvoiceRow, PaymentRow } from '@/lib/customer/portal-data'

interface CustomerBillingViewProps {
  studioName: string
  invoices: InvoiceRow[]
  payments: PaymentRow[]
  razorpayConfigured: boolean
}

export default function CustomerBillingView({
  studioName,
  invoices,
  payments,
  razorpayConfigured,
}: CustomerBillingViewProps) {
  const [receiptInvoice, setReceiptInvoice] = useState<InvoiceRow | null>(null)
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null)

  const totalBilled = invoices
    .filter((i) => i.status !== 'cancelled')
    .reduce((sum, i) => sum + Number(i.amount), 0)

  const totalPaid = invoices
    .filter((i) => i.status !== 'cancelled' && i.status !== 'refunded')
    .reduce(
      (sum, i) => sum + computeInvoiceBalance(Number(i.amount), Number(i.amount_paid || 0)).paid,
      0
    )

  const totalDue = invoices
    .filter((i) => i.status === 'unpaid' || i.status === 'partially_paid')
    .reduce(
      (sum, i) =>
        sum + computeInvoiceBalance(Number(i.amount), Number(i.amount_paid || 0)).remaining,
      0
    )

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
        toast.error('Unable to load Razorpay Checkout.')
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
    <div className="space-y-6">
      <PageHeader
        title="Billing & Invoices"
        description="View studio invoices, outstanding balances, itemized payments, and printable receipts."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KPICard label="Total Billed" value={totalBilled} prefix="₹" iconName="currency" />
        <KPICard
          label="Total Paid"
          value={totalPaid}
          prefix="₹"
          iconName="chart"
          accent="success"
        />
        <KPICard
          label="Outstanding Balance"
          value={totalDue}
          prefix="₹"
          iconName="clock"
          accent={totalDue > 0 ? 'gold' : 'success'}
        />
      </div>

      {invoices.length === 0 ? (
        <EmptyState
          icon={<Receipt weight="duotone" className="size-6 text-accent-400" />}
          title="No billing statements"
          description="Your session invoices and payment receipts will appear here."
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
              <div className="space-y-2 rounded-xl border border-border-default bg-bg-surface p-4">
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
    </div>
  )
}
