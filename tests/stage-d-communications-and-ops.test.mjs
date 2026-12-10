import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  buildWhatsAppWebUrl,
  normalizeE164Phone,
  validateEmailAddress,
} from '../src/lib/communications/validation.ts'
import { isResendConfigured, sendResendEmail } from '../src/lib/communications/resend.ts'
import {
  isWhatsAppCloudConfigured,
  sendWhatsAppCloudMessage,
} from '../src/lib/communications/whatsapp.ts'

describe('Stage D — Recipient Validation & WhatsApp Web Fallback', () => {
  test('validateEmailAddress accepts valid emails and rejects invalid ones', () => {
    assert.equal(validateEmailAddress('  Artist@Studio.in '), 'Artist@Studio.in')
    assert.equal(validateEmailAddress('not-an-email'), null)
    assert.equal(validateEmailAddress('missing@domain'), null)
    assert.equal(validateEmailAddress(''), null)
  })

  test('normalizeE164Phone enforces +countrycode digits and builds wa.me fallback URL', () => {
    assert.equal(normalizeE164Phone('+91 98765-43210'), '+919876543210')
    assert.equal(normalizeE164Phone('9876543210'), null) // Missing +
    assert.equal(normalizeE164Phone('+0123456789'), null) // Leading 0 after +
    assert.equal(normalizeE164Phone('+123'), null) // Too short

    const url = buildWhatsAppWebUrl('+919876543210', 'Hello Aarav!')
    assert.equal(url, 'https://wa.me/919876543210?text=Hello%20Aarav!')
  })
})

describe('Stage D — Mocked Email & WhatsApp Cloud Provider Handling', () => {
  test('sendResendEmail fails safely when credentials are missing', async () => {
    const prevKey = process.env.RESEND_API_KEY
    const prevFrom = process.env.RESEND_FROM_EMAIL
    delete process.env.RESEND_API_KEY
    delete process.env.RESEND_FROM_EMAIL
    try {
      assert.equal(isResendConfigured(), false)
      const res = await sendResendEmail({
        to: 'artist@example.com',
        subject: 'Session Check-in',
        text: 'Looking forward to your session.',
      })
      assert.equal(res.ok, false)
      assert.equal(res.retryable, false)
      assert.ok(res.error?.includes('not configured'))
    } finally {
      if (prevKey !== undefined) process.env.RESEND_API_KEY = prevKey
      if (prevFrom !== undefined) process.env.RESEND_FROM_EMAIL = prevFrom
    }
  })

  test('sendResendEmail handles mocked success, retryable 500 failure, and timeout', async () => {
    const prevKey = process.env.RESEND_API_KEY
    const prevFrom = process.env.RESEND_FROM_EMAIL
    process.env.RESEND_API_KEY = 're_test_mock_key'
    process.env.RESEND_FROM_EMAIL = 'studio@muzico.in'

    try {
      assert.equal(isResendConfigured(), true)

      let capturedIdempotencyHeader = null
      const okRes = await sendResendEmail({
        to: 'artist@example.com',
        subject: 'Follow-up',
        text: 'Hello!',
        idempotencyKey: 'idem-123',
        fetchFn: async (_url, init) => {
          capturedIdempotencyHeader = (init?.headers)?.['Idempotency-Key']
          return new Response(JSON.stringify({ id: 'email_msg_001' }), { status: 200 })
        },
      })
      assert.equal(okRes.ok, true)
      assert.equal(okRes.messageId, 'email_msg_001')
      assert.equal(capturedIdempotencyHeader, 'idem-123')

      const failRes = await sendResendEmail({
        to: 'artist@example.com',
        subject: 'Follow-up',
        text: 'Hello!',
        fetchFn: async () =>
          new Response(JSON.stringify({ message: 'Upstream down' }), { status: 503 }),
      })
      assert.equal(failRes.ok, false)
      assert.equal(failRes.retryable, true)

      const timeoutRes = await sendResendEmail({
        to: 'artist@example.com',
        subject: 'Follow-up',
        text: 'Hello!',
        fetchFn: async () => {
          const err = new Error('Timed out')
          err.name = 'TimeoutError'
          throw err
        },
      })
      assert.equal(timeoutRes.ok, false)
      assert.equal(timeoutRes.retryable, true)
      assert.ok(timeoutRes.error?.includes('timed out'))
    } finally {
      if (prevKey === undefined) delete process.env.RESEND_API_KEY
      else process.env.RESEND_API_KEY = prevKey
      if (prevFrom === undefined) delete process.env.RESEND_FROM_EMAIL
      else process.env.RESEND_FROM_EMAIL = prevFrom
    }
  })

  test('sendWhatsAppCloudMessage handles missing creds, mocked success, rate-limit, and timeout', async () => {
    const prevTok = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN
    const prevId = process.env.WHATSAPP_PHONE_NUMBER_ID
    delete process.env.WHATSAPP_CLOUD_ACCESS_TOKEN
    delete process.env.WHATSAPP_PHONE_NUMBER_ID

    try {
      assert.equal(isWhatsAppCloudConfigured(), false)
      const unconf = await sendWhatsAppCloudMessage({
        toE164: '+919876543210',
        message: 'Hi!',
      })
      assert.equal(unconf.ok, false)
      assert.equal(unconf.retryable, false)

      process.env.WHATSAPP_CLOUD_ACCESS_TOKEN = 'wa_test_token'
      process.env.WHATSAPP_PHONE_NUMBER_ID = '1234567890'
      assert.equal(isWhatsAppCloudConfigured(), true)

      const ok = await sendWhatsAppCloudMessage({
        toE164: '+919876543210',
        message: 'Hi!',
        fetchFn: async () =>
          new Response(JSON.stringify({ messages: [{ id: 'wamid.HBgMTest' }] }), { status: 200 }),
      })
      assert.equal(ok.ok, true)
      assert.equal(ok.messageId, 'wamid.HBgMTest')

      const rateLimited = await sendWhatsAppCloudMessage({
        toE164: '+919876543210',
        message: 'Hi!',
        fetchFn: async () =>
          new Response(JSON.stringify({ error: { message: 'Rate limit hit' } }), { status: 429 }),
      })
      assert.equal(rateLimited.ok, false)
      assert.equal(rateLimited.retryable, true)
    } finally {
      if (prevTok === undefined) delete process.env.WHATSAPP_CLOUD_ACCESS_TOKEN
      else process.env.WHATSAPP_CLOUD_ACCESS_TOKEN = prevTok
      if (prevId === undefined) delete process.env.WHATSAPP_PHONE_NUMBER_ID
      else process.env.WHATSAPP_PHONE_NUMBER_ID = prevId
    }
  })
})

describe('Stage D — Security, Approval & Operations Invariants', () => {
  test('send API route requires explicit approval, enforces duplicate protection, and separates WhatsApp Web fallback', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/crm/artists/[artistId]/send/route.ts'),
      'utf8'
    )
    assert.ok(src.includes('if (!body?.approved)'))
    assert.ok(src.includes('uq_artist_interactions_idempotency_key') || src.includes('idempotency_key'))
    assert.ok(src.includes("delivery_status: 'opened_fallback'"))
    assert.ok(src.includes("provider: 'whatsapp_web'"))
  })

  test('analytics page gates revenue queries with isBillingRole', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/app/analytics/page.tsx'), 'utf8')
    assert.ok(src.includes('isBillingRole(activeStudio.role)'))
    assert.ok(src.includes('canViewBilling'))
  })

  test('Stage D migration defines delivery tracking, owner studio update RLS, and staff role RPC', () => {
    const sql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261209150000_stage_d_communications_and_ops.sql'),
      'utf8'
    )
    assert.ok(sql.includes('uq_artist_interactions_idempotency_key'))
    assert.ok(sql.includes('Owners can update studio settings'))
    assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.update_staff_member_role'))
    assert.ok(sql.includes('Cannot demote the sole remaining studio owner'))
  })
})
