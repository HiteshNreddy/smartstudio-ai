import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { computeInvoiceBalance } from '@/lib/billing/invoice-state'
import {
  createRazorpayOrder,
  getRazorpayPublicKeyId,
  isRazorpayConfigured,
} from '@/lib/billing/razorpay'

export async function POST(req: Request) {
  try {
    if (!isRazorpayConfigured()) {
      return NextResponse.json(
        { error: 'Razorpay online payments are not configured in this environment.' },
        { status: 503 }
      )
    }

    const supabase = await createServerSupabaseClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json().catch(() => null)) as {
      invoiceId?: string
      amount?: number
    } | null

    const invoiceId = body?.invoiceId?.trim()
    if (!invoiceId) {
      return NextResponse.json({ error: 'invoiceId is required.' }, { status: 400 })
    }

    const { data: invoice, error: invError } = await supabase
      .from('invoices')
      .select('id, studio_id, artist_id, amount, amount_paid, status')
      .eq('id', invoiceId)
      .single()

    if (invError || !invoice) {
      return NextResponse.json({ error: 'Invoice not found or access denied.' }, { status: 404 })
    }

    if (invoice.status !== 'unpaid' && invoice.status !== 'partially_paid') {
      return NextResponse.json(
        { error: `Invoice cannot be paid online while status is "${invoice.status}".` },
        { status: 400 }
      )
    }

    const balance = computeInvoiceBalance(
      Number(invoice.amount),
      Number(invoice.amount_paid || 0)
    )

    const requestedAmount =
      typeof body?.amount === 'number' && Number.isFinite(body.amount)
        ? Number(body.amount.toFixed(2))
        : balance.remaining

    if (requestedAmount <= 0 || requestedAmount > balance.remaining) {
      return NextResponse.json(
        {
          error: `Requested amount must be between ₹1 and remaining balance ₹${balance.remaining}.`,
        },
        { status: 400 }
      )
    }

    const order = await createRazorpayOrder({
      amountInr: requestedAmount,
      receipt: `inv_${invoice.id.slice(0, 12)}_${Date.now()}`,
      notes: {
        invoice_id: invoice.id,
        studio_id: invoice.studio_id,
        artist_id: invoice.artist_id,
        requested_amount_inr: requestedAmount.toFixed(2),
      },
    })

    return NextResponse.json({
      orderId: order.id,
      amountPaise: order.amount,
      amountInr: requestedAmount,
      currency: order.currency,
      keyId: getRazorpayPublicKeyId(),
      invoiceId: invoice.id,
    })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create payment order.' },
      { status: 500 }
    )
  }
}
