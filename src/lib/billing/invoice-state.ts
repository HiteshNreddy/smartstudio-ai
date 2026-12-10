import type { InvoiceStatus } from '@/lib/supabase/database.types'

const VALID_TRANSITIONS: Record<InvoiceStatus, readonly InvoiceStatus[]> = {
  unpaid: ['partially_paid', 'paid', 'cancelled'],
  partially_paid: ['paid', 'refunded'],
  paid: ['refunded'],
  refunded: [],
  cancelled: [],
}

export function canTransitionInvoiceStatus(
  from: InvoiceStatus,
  to: InvoiceStatus
): boolean {
  if (from === to) return false
  return VALID_TRANSITIONS[from]?.includes(to) ?? false
}

export function canDeleteInvoiceStatus(status: InvoiceStatus): boolean {
  return status === 'unpaid' || status === 'cancelled'
}

export function canEditInvoiceFields(status: InvoiceStatus): boolean {
  return status === 'unpaid' || status === 'partially_paid'
}

export function computeInvoiceBalance(amount: number, amountPaid: number): {
  total: number
  paid: number
  remaining: number
} {
  const total = Math.max(0, Number(amount) || 0)
  const paid = Math.max(0, Math.min(total, Number(amountPaid) || 0))
  const remaining = Math.max(0, Math.round((total - paid) * 100) / 100)
  return { total, paid, remaining }
}
