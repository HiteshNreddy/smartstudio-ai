import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {
  formatUtcIsoInStudioZone,
  getBusyRoomSlotsForDate,
  parseStudioDateTimeToUtcIso,
  validateBookingWindow,
} from '../src/lib/bookings/schedule.ts'
import {
  canDeleteInvoiceStatus,
  canEditInvoiceFields,
  canTransitionInvoiceStatus,
  computeInvoiceBalance,
} from '../src/lib/billing/invoice-state.ts'
import {
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from '../src/lib/billing/razorpay.ts'

describe('Stage C — Studio Timezone & Booking Schedule Validation', () => {
  test('parseStudioDateTimeToUtcIso converts Asia/Kolkata wall time to exact UTC independent of host TZ', () => {
    // 14:30 IST (UTC+05:30) == 09:00:00.000Z UTC
    const utcIso = parseStudioDateTimeToUtcIso('2026-12-20', '14:30', 'Asia/Kolkata')
    assert.equal(utcIso, '2026-12-20T09:00:00.000Z')

    const roundTrip = formatUtcIsoInStudioZone(utcIso, 'Asia/Kolkata')
    assert.deepEqual(roundTrip, { date: '2026-12-20', time: '14:30' })
  })

  test('validateBookingWindow enforces operating hours, past dates, and duration bounds', () => {
    const fixedNow = Date.parse('2026-12-10T06:00:00.000Z') // 11:30 IST

    // Valid future slot within 08:00 - 23:00 IST
    const ok = validateBookingWindow({
      date: '2026-12-10',
      startTime: '14:00',
      durationHours: 3,
      timeZone: 'Asia/Kolkata',
      openingHour: 8,
      closingHour: 23,
      nowMs: fixedNow,
    })
    assert.equal(ok.valid, true)
    if (ok.valid) {
      assert.equal(ok.startIso, '2026-12-10T08:30:00.000Z')
      assert.equal(ok.endIso, '2026-12-10T11:30:00.000Z')
    }

    // Past time rejected when allowPast=false
    const past = validateBookingWindow({
      date: '2026-12-10',
      startTime: '10:00',
      durationHours: 2,
      timeZone: 'Asia/Kolkata',
      nowMs: fixedNow,
      allowPast: false,
    })
    assert.equal(past.valid, false)

    // Before opening hour rejected
    const tooEarly = validateBookingWindow({
      date: '2026-12-11',
      startTime: '06:30',
      durationHours: 2,
      timeZone: 'Asia/Kolkata',
      openingHour: 8,
      closingHour: 23,
      nowMs: fixedNow,
    })
    assert.equal(tooEarly.valid, false)

    // Past closing hour rejected
    const tooLate = validateBookingWindow({
      date: '2026-12-11',
      startTime: '21:30',
      durationHours: 3,
      timeZone: 'Asia/Kolkata',
      openingHour: 8,
      closingHour: 23,
      nowMs: fixedNow,
    })
    assert.equal(tooLate.valid, false)
  })

  test('getBusyRoomSlotsForDate returns only active slots for matching room and IST date', () => {
    const slots = getBusyRoomSlotsForDate(
      [
        {
          id: 'b1',
          room_id: 'room-a',
          start_time: '2026-12-20T09:00:00.000Z', // 14:30 IST
          end_time: '2026-12-20T11:00:00.000Z', // 16:30 IST
          status: 'confirmed',
          artists: { name: 'Aarav' },
        },
        {
          id: 'b2',
          room_id: 'room-a',
          start_time: '2026-12-20T12:00:00.000Z',
          end_time: '2026-12-20T13:00:00.000Z',
          status: 'cancelled',
          artists: { name: 'Cancelled Artist' },
        },
        {
          id: 'b3',
          room_id: 'room-b',
          start_time: '2026-12-20T09:00:00.000Z',
          end_time: '2026-12-20T11:00:00.000Z',
          status: 'confirmed',
          artists: { name: 'Other Room' },
        },
      ],
      'room-a',
      '2026-12-20',
      'Asia/Kolkata'
    )

    assert.equal(slots.length, 1)
    assert.equal(slots[0].startTime, '14:30')
    assert.equal(slots[0].endTime, '16:30')
    assert.equal(slots[0].label, '14:30 – 16:30')
    assert.equal(slots[0].status, 'confirmed')
  })
})

describe('Stage C — Invoice Lifecycle & Partial Payment State Machine', () => {
  test('blocks invalid paid -> unpaid reopen and terminal transitions', () => {
    assert.equal(canTransitionInvoiceStatus('paid', 'unpaid'), false)
    assert.equal(canTransitionInvoiceStatus('paid', 'partially_paid'), false)
    assert.equal(canTransitionInvoiceStatus('paid', 'refunded'), true)
    assert.equal(canTransitionInvoiceStatus('refunded', 'paid'), false)
    assert.equal(canTransitionInvoiceStatus('cancelled', 'paid'), false)
    assert.equal(canTransitionInvoiceStatus('unpaid', 'partially_paid'), true)
    assert.equal(canTransitionInvoiceStatus('unpaid', 'cancelled'), true)
    assert.equal(canTransitionInvoiceStatus('partially_paid', 'paid'), true)
  })

  test('restricts deletion and editing on settled or partially paid invoices', () => {
    assert.equal(canDeleteInvoiceStatus('unpaid'), true)
    assert.equal(canDeleteInvoiceStatus('cancelled'), true)
    assert.equal(canDeleteInvoiceStatus('partially_paid'), false)
    assert.equal(canDeleteInvoiceStatus('paid'), false)
    assert.equal(canDeleteInvoiceStatus('refunded'), false)

    assert.equal(canEditInvoiceFields('unpaid'), true)
    assert.equal(canEditInvoiceFields('partially_paid'), true)
    assert.equal(canEditInvoiceFields('paid'), false)
    assert.equal(canEditInvoiceFields('cancelled'), false)
  })

  test('computeInvoiceBalance calculates paid and remaining amounts safely', () => {
    assert.deepEqual(computeInvoiceBalance(10000, 3500), {
      total: 10000,
      paid: 3500,
      remaining: 6500,
    })
    assert.deepEqual(computeInvoiceBalance(10000, 12000), {
      total: 10000,
      paid: 10000,
      remaining: 0,
    })
  })
})

describe('Stage C — Razorpay HMAC-SHA256 Verification', () => {
  test('verifyRazorpayCheckoutSignature validates authentic order_id|payment_id HMAC', () => {
    const secret = 'rzp_test_secret_12345'
    const orderId = 'order_Test123'
    const paymentId = 'pay_Test456'
    const sig = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex')

    assert.equal(
      verifyRazorpayCheckoutSignature({ orderId, paymentId, signature: sig, secret }),
      true
    )
    assert.equal(
      verifyRazorpayCheckoutSignature({
        orderId,
        paymentId: 'pay_Tampered',
        signature: sig,
        secret,
      }),
      false
    )
  })

  test('verifyRazorpayWebhookSignature validates raw payload HMAC', () => {
    const webhookSecret = 'whsec_test_999'
    const rawBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1' } } } })
    const sig = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex')

    assert.equal(
      verifyRazorpayWebhookSignature({ rawBody, signature: sig, webhookSecret }),
      true
    )
    assert.equal(
      verifyRazorpayWebhookSignature({ rawBody: rawBody + ' ', signature: sig, webhookSecret }),
      false
    )
    assert.equal(
      verifyRazorpayWebhookSignature({ rawBody, signature: 'bad', webhookSecret }),
      false
    )
  })
})

describe('Stage C — Migration & Webhook Middleware Invariants', () => {
  test('Stage C migration creates payments ledger, atomic RPC, and customer cancel RPC', () => {
    const sql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261209140000_stage_c_bookings_invoices_payments.sql'),
      'utf8'
    )
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.payments'))
    assert.ok(sql.includes('uq_payments_provider_payment_id'))
    assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.record_invoice_payment'))
    assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.cancel_customer_booking'))
    assert.ok(sql.includes('protect_paid_invoices'))
    assert.ok(sql.includes('prevent_paid_invoice_deletion'))
  })

  test('middleware exempts Razorpay webhook from user cookie 401 gate', () => {
    const mw = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/supabase/middleware.ts'),
      'utf8'
    )
    assert.ok(mw.includes("/api/payments/razorpay/webhook"))
  })
})
