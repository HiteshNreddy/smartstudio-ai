import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import {
  isRazorpayConfigured,
  verifyRazorpayCheckoutSignature,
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
      razorpay_order_id?: string
      razorpay_payment_id?: string
      razorpay_signature?: string
      amount?: number
    } | null

    const invoiceId = body?.invoiceId?.trim()
    const orderId = body?.razorpay_order_id?.trim()
    const paymentId = body?.razorpay_payment_id?.trim()
    const signature = body?.razorpay_signature?.trim()
    const amount = Number(body?.amount)

    if (!invoiceId || !orderId || !paymentId || !signature || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: 'Missing required payment verification fields.' },
        { status: 400 }
      )
    }

    const signatureValid = verifyRazorpayCheckoutSignature({
      orderId,
      paymentId,
      signature,
    })

    if (!signatureValid) {
      return NextResponse.json(
        { error: 'Invalid payment signature. Payment rejected.' },
        { status: 400 }
      )
    }

    const { data, error } = await supabase.rpc('record_invoice_payment', {
      p_invoice_id: invoiceId,
      p_amount: amount,
      p_method: 'razorpay',
      p_provider: 'razorpay',
      p_provider_order_id: orderId,
      p_provider_payment_id: paymentId,
      p_reference: paymentId,
      p_notes: 'Verified via Razorpay Checkout',
    })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ success: true, result: data })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Payment verification failed.' },
      { status: 500 }
    )
  }
}
