import crypto from 'node:crypto'

export function isRazorpayConfigured(): boolean {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim()
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim()
  return Boolean(keyId && keySecret && !keyId.includes('your-') && !keySecret.includes('your-'))
}

export function isRazorpayWebhookConfigured(): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim()
  return Boolean(secret && !secret.includes('your-'))
}

export function getRazorpayPublicKeyId(): string | null {
  return isRazorpayConfigured() ? process.env.RAZORPAY_KEY_ID!.trim() : null
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a.trim().toLowerCase(), 'utf8')
  const bufB = Buffer.from(b.trim().toLowerCase(), 'utf8')
  if (bufA.length !== bufB.length || bufA.length === 0) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function verifyRazorpayCheckoutSignature(params: {
  orderId: string
  paymentId: string
  signature: string
  secret?: string
}): boolean {
  const secret = params.secret ?? process.env.RAZORPAY_KEY_SECRET?.trim()
  if (!secret || !params.orderId || !params.paymentId || !params.signature) {
    return false
  }
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex')
  return timingSafeHexEqual(expected, params.signature)
}

export function verifyRazorpayWebhookSignature(params: {
  rawBody: string
  signature: string | null | undefined
  webhookSecret?: string
}): boolean {
  const secret = params.webhookSecret ?? process.env.RAZORPAY_WEBHOOK_SECRET?.trim()
  if (!secret || !params.rawBody || !params.signature) {
    return false
  }
  const expected = crypto
    .createHmac('sha256', secret)
    .update(params.rawBody)
    .digest('hex')
  return timingSafeHexEqual(expected, params.signature)
}

export async function createRazorpayOrder(input: {
  amountInr: number
  receipt: string
  notes?: Record<string, string>
}): Promise<{ id: string; amount: number; currency: string; receipt: string }> {
  if (!isRazorpayConfigured()) {
    throw new Error('Razorpay credentials are not configured on the server.')
  }

  const keyId = process.env.RAZORPAY_KEY_ID!.trim()
  const keySecret = process.env.RAZORPAY_KEY_SECRET!.trim()
  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64')
  const amountPaise = Math.round(input.amountInr * 100)

  if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
    throw new Error('Invalid order amount.')
  }

  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: input.receipt.slice(0, 40),
      notes: input.notes || {},
    }),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => 'Razorpay order creation failed')
    throw new Error(`Razorpay API error (${res.status}): ${errText}`)
  }

  return (await res.json()) as { id: string; amount: number; currency: string; receipt: string }
}
