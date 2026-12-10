import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import {
  isRazorpayWebhookConfigured,
  verifyRazorpayWebhookSignature,
} from '@/lib/billing/razorpay'

interface RazorpayWebhookPayload {
  event?: string
  payload?: {
    payment?: {
      entity?: {
        id?: string
        order_id?: string
        amount?: number
        currency?: string
        status?: string
        notes?: Record<string, string>
      }
    }
  }
}

export async function POST(req: Request) {
  try {
    if (!isRazorpayWebhookConfigured()) {
      return NextResponse.json(
        { error: 'Razorpay webhook verification is not configured.' },
        { status: 503 }
      )
    }

    const signature = req.headers.get('x-razorpay-signature')
    const rawBody = await req.text()

    if (!signature || !verifyRazorpayWebhookSignature({ rawBody, signature })) {
      return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 })
    }

    const body = JSON.parse(rawBody) as RazorpayWebhookPayload
    if (body.event !== 'payment.captured') {
      return NextResponse.json({ received: true, ignored: body.event || 'unknown' })
    }

    const payment = body.payload?.payment?.entity
    const invoiceId = payment?.notes?.invoice_id?.trim()
    const providerPaymentId = payment?.id?.trim()
    const providerOrderId = payment?.order_id?.trim() || null
    const amountInr = Number(((payment?.amount ?? 0) / 100).toFixed(2))

    if (!invoiceId || !providerPaymentId || !Number.isFinite(amountInr) || amountInr <= 0) {
      return NextResponse.json(
        { error: 'Webhook payload missing invoice_id, payment id, or valid amount.' },
        { status: 400 }
      )
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { error: 'Service-role configuration missing for webhook settlement.' },
        { status: 503 }
      )
    }

    const admin = createClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    // Idempotency check
    const { data: existingPayment } = await admin
      .from('payments')
      .select('id')
      .eq('provider_payment_id', providerPaymentId)
      .maybeSingle()

    if (existingPayment) {
      return NextResponse.json({ received: true, duplicate: true, paymentId: existingPayment.id })
    }

    const { data: invoice, error: invErr } = await admin
      .from('invoices')
      .select('id, studio_id, artist_id, amount, amount_paid, status')
      .eq('id', invoiceId)
      .single()

    if (invErr || !invoice) {
      return NextResponse.json({ error: 'Referenced invoice not found.' }, { status: 404 })
    }

    const { data: insertedPayment, error: insertErr } = await admin
      .from('payments')
      .insert({
        studio_id: invoice.studio_id,
        invoice_id: invoice.id,
        artist_id: invoice.artist_id,
        amount: amountInr,
        currency: 'INR',
        method: 'razorpay',
        provider: 'razorpay',
        provider_order_id: providerOrderId,
        provider_payment_id: providerPaymentId,
        reference: providerPaymentId,
        status: 'captured',
        notes: 'Settled via Razorpay webhook',
      })
      .select('id')
      .single()

    if (insertErr) {
      if (insertErr.code === '23505') {
        return NextResponse.json({ received: true, duplicate: true })
      }
      return NextResponse.json({ error: insertErr.message }, { status: 500 })
    }

    const newAmountPaid = Number(
      Math.min(Number(invoice.amount), Number(invoice.amount_paid || 0) + amountInr).toFixed(2)
    )
    const nextStatus = newAmountPaid >= Number(invoice.amount) ? 'paid' : 'partially_paid'

    await admin
      .from('invoices')
      .update({
        amount_paid: newAmountPaid,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', invoice.id)

    await admin.from('audit_logs').insert({
      studio_id: invoice.studio_id,
      user_id: null,
      action: 'razorpay_webhook_payment_captured',
      entity_type: 'invoice',
      entity_id: invoice.id,
      details: {
        payment_id: insertedPayment?.id,
        provider_payment_id: providerPaymentId,
        provider_order_id: providerOrderId,
        amount: amountInr,
        new_status: nextStatus,
      },
    })

    return NextResponse.json({
      received: true,
      duplicate: false,
      paymentId: insertedPayment?.id,
      status: nextStatus,
    })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Webhook processing failed.' },
      { status: 500 }
    )
  }
}
