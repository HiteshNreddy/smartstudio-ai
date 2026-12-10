'use server'

import { revalidatePath } from 'next/cache'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import {
  isSupabaseConfigured,
  requireAuthenticatedUser,
  getActiveStudio,
  assertStudioRole,
} from '@/lib/supabase/auth'
import type { InvoiceStatus, Json, PaymentMethod } from '@/lib/supabase/database.types'
import {
  canDeleteInvoiceStatus,
  canEditInvoiceFields,
  canTransitionInvoiceStatus,
} from '@/lib/billing/invoice-state'

export interface InvoiceActionState {
  error?: string
  success?: boolean
}

const BILLING_ROLES = ['owner' as const, 'admin' as const]
const VALID_INVOICE_STATUSES: InvoiceStatus[] = [
  'unpaid',
  'partially_paid',
  'paid',
  'refunded',
  'cancelled',
]
const VALID_MANUAL_METHODS: PaymentMethod[] = ['cash', 'upi', 'bank_transfer']

async function logInvoiceAudit(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  params: {
    studioId: string
    userId: string
    action: string
    entityId: string
    details?: Record<string, unknown>
  }
) {
  await supabase.from('audit_logs').insert({
    studio_id: params.studioId,
    user_id: params.userId,
    action: params.action,
    entity_type: 'invoice',
    entity_id: params.entityId,
    details: (params.details ?? {}) as Json,
  })
}

export async function createInvoiceAction(
  _prevState: InvoiceActionState,
  formData: FormData
): Promise<InvoiceActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured. Supply credentials in .env.local.' }
  }

  try {
    const user = await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) {
      return { error: 'No active studio found.' }
    }

    await assertStudioRole(activeStudio.studio.id, BILLING_ROLES)

    const artistId = (formData.get('artist_id') as string)?.trim()
    const bookingId = (formData.get('booking_id') as string)?.trim() || null
    const amountInrStr = formData.get('amount') as string
    const dueDateStr = (formData.get('due_date') as string)?.trim() || null
    const status = (formData.get('status') as InvoiceStatus) || 'unpaid'

    if (!artistId) {
      return { error: 'Please select an artist for the invoice.' }
    }

    const amount = parseFloat(amountInrStr)
    if (isNaN(amount) || amount <= 0) {
      return { error: 'Please enter a valid invoice amount in INR.' }
    }

    if (status !== 'unpaid' && status !== 'paid') {
      return { error: 'New invoices must start as Unpaid or Paid.' }
    }

    const studioId = activeStudio.studio.id
    const supabase = await createServerSupabaseClient()

    const { data: artistRow } = await supabase
      .from('artists')
      .select('id')
      .eq('id', artistId)
      .eq('studio_id', studioId)
      .maybeSingle()

    if (!artistRow) {
      return { error: 'Selected artist does not belong to this studio.' }
    }

    if (bookingId) {
      const { data: bookingRow } = await supabase
        .from('bookings')
        .select('id')
        .eq('id', bookingId)
        .eq('studio_id', studioId)
        .maybeSingle()

      if (!bookingRow) {
        return { error: 'Selected booking does not belong to this studio.' }
      }
    }

    const { data: created, error } = await supabase
      .from('invoices')
      .insert({
        studio_id: studioId,
        artist_id: artistId,
        booking_id: bookingId,
        booking_studio_id: bookingId ? studioId : null,
        amount,
        amount_paid: status === 'paid' ? amount : 0,
        status,
        due_date: dueDateStr ? new Date(dueDateStr).toISOString() : null,
      })
      .select('id')
      .single()

    if (error) {
      return { error: error.message }
    }

    if (created?.id) {
      await logInvoiceAudit(supabase, {
        studioId,
        userId: user.id,
        action: 'invoice_created',
        entityId: created.id,
        details: { artistId, bookingId, amount, status },
      })
    }

    revalidatePath('/invoices')
    revalidatePath('/customer')
    revalidatePath('/analytics')
    revalidatePath('/')
    return { success: true }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to create invoice.' }
  }
}

export async function updateInvoiceAction(
  invoiceId: string,
  formData: FormData
): Promise<InvoiceActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    const user = await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) return { error: 'No active studio found.' }

    await assertStudioRole(activeStudio.studio.id, BILLING_ROLES)

    const amount = parseFloat(formData.get('amount') as string)
    const dueDateStr = (formData.get('due_date') as string)?.trim() || null

    if (isNaN(amount) || amount <= 0) {
      return { error: 'Please enter a valid invoice amount in INR.' }
    }

    const supabase = await createServerSupabaseClient()
    const { data: current, error: fetchError } = await supabase
      .from('invoices')
      .select('id, status, amount_paid')
      .eq('id', invoiceId)
      .eq('studio_id', activeStudio.studio.id)
      .single()

    if (fetchError || !current) {
      return { error: 'Invoice not found.' }
    }

    if (!canEditInvoiceFields(current.status)) {
      return { error: `Invoices with status "${current.status}" cannot be edited.` }
    }

    if (amount < Number(current.amount_paid || 0)) {
      return {
        error: `Amount cannot be less than already collected ₹${Number(current.amount_paid).toLocaleString('en-IN')}.`,
      }
    }

    const nextStatus: InvoiceStatus =
      amount <= Number(current.amount_paid || 0)
        ? 'paid'
        : Number(current.amount_paid || 0) > 0
          ? 'partially_paid'
          : 'unpaid'

    const { error } = await supabase
      .from('invoices')
      .update({
        amount,
        due_date: dueDateStr ? new Date(dueDateStr).toISOString() : null,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', invoiceId)
      .eq('studio_id', activeStudio.studio.id)

    if (error) return { error: error.message }

    await logInvoiceAudit(supabase, {
      studioId: activeStudio.studio.id,
      userId: user.id,
      action: 'invoice_updated',
      entityId: invoiceId,
      details: { amount, dueDateStr, nextStatus },
    })

    revalidatePath('/invoices')
    revalidatePath('/customer')
    revalidatePath('/analytics')
    revalidatePath('/')
    return { success: true }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to update invoice.' }
  }
}

export async function updateInvoiceStatusAction(
  invoiceId: string,
  newStatus: InvoiceStatus
): Promise<InvoiceActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    const user = await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) return { error: 'No active studio found.' }

    await assertStudioRole(activeStudio.studio.id, BILLING_ROLES)

    if (!VALID_INVOICE_STATUSES.includes(newStatus)) {
      return { error: 'Invalid invoice status.' }
    }

    const supabase = await createServerSupabaseClient()
    const { data: current, error: fetchError } = await supabase
      .from('invoices')
      .select('id, status, amount')
      .eq('id', invoiceId)
      .eq('studio_id', activeStudio.studio.id)
      .single()

    if (fetchError || !current) {
      return { error: 'Invoice not found.' }
    }

    if (!canTransitionInvoiceStatus(current.status, newStatus)) {
      return {
        error: `Cannot transition invoice from "${current.status}" to "${newStatus}".`,
      }
    }

    const updatePayload: {
      status: InvoiceStatus
      amount_paid?: number
      updated_at: string
    } = {
      status: newStatus,
      updated_at: new Date().toISOString(),
    }

    if (newStatus === 'paid') {
      updatePayload.amount_paid = Number(current.amount)
    }

    const { error } = await supabase
      .from('invoices')
      .update(updatePayload)
      .eq('id', invoiceId)
      .eq('studio_id', activeStudio.studio.id)

    if (error) return { error: error.message }

    await logInvoiceAudit(supabase, {
      studioId: activeStudio.studio.id,
      userId: user.id,
      action: `invoice_marked_${newStatus}`,
      entityId: invoiceId,
      details: { previousStatus: current.status, newStatus },
    })

    revalidatePath('/invoices')
    revalidatePath('/customer')
    revalidatePath('/analytics')
    revalidatePath('/')
    return { success: true }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to update invoice status.' }
  }
}

export async function recordManualPaymentAction(
  invoiceId: string,
  formData: FormData
): Promise<InvoiceActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) return { error: 'No active studio found.' }

    await assertStudioRole(activeStudio.studio.id, BILLING_ROLES)

    const amount = parseFloat(formData.get('amount') as string)
    const method = (formData.get('method') as PaymentMethod) || 'upi'
    const reference = (formData.get('reference') as string)?.trim() || null
    const notes = (formData.get('notes') as string)?.trim() || null

    if (isNaN(amount) || amount <= 0) {
      return { error: 'Payment amount must be greater than zero.' }
    }

    if (!VALID_MANUAL_METHODS.includes(method)) {
      return { error: 'Invalid manual payment method selected.' }
    }

    const supabase = await createServerSupabaseClient()
    const { error } = await supabase.rpc('record_invoice_payment', {
      p_invoice_id: invoiceId,
      p_amount: amount,
      p_method: method,
      p_provider: 'manual',
      p_reference: reference,
      p_notes: notes,
    })

    if (error) {
      return { error: error.message }
    }

    revalidatePath('/invoices')
    revalidatePath('/customer')
    revalidatePath('/analytics')
    revalidatePath('/')
    return { success: true }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to record payment.' }
  }
}

export async function deleteInvoiceAction(invoiceId: string): Promise<InvoiceActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    const user = await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) return { error: 'No active studio found.' }

    await assertStudioRole(activeStudio.studio.id, BILLING_ROLES)

    const supabase = await createServerSupabaseClient()
    const { data: current } = await supabase
      .from('invoices')
      .select('id, status')
      .eq('id', invoiceId)
      .eq('studio_id', activeStudio.studio.id)
      .maybeSingle()

    if (!current) {
      return { error: 'Invoice not found.' }
    }

    if (!canDeleteInvoiceStatus(current.status)) {
      return {
        error: `Settled or partially paid invoices ("${current.status}") cannot be deleted.`,
      }
    }

    const { error } = await supabase
      .from('invoices')
      .delete()
      .eq('id', invoiceId)
      .eq('studio_id', activeStudio.studio.id)

    if (error) return { error: error.message }

    await logInvoiceAudit(supabase, {
      studioId: activeStudio.studio.id,
      userId: user.id,
      action: 'invoice_deleted',
      entityId: invoiceId,
      details: { previousStatus: current.status },
    })

    revalidatePath('/invoices')
    revalidatePath('/customer')
    revalidatePath('/analytics')
    revalidatePath('/')
    return { success: true }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to delete invoice.' }
  }
}
