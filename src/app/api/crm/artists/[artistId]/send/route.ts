import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { getActiveStudio } from '@/lib/supabase/auth'
import type { Json } from '@/lib/supabase/database.types'
import {
  buildWhatsAppWebUrl,
  normalizeE164Phone,
  validateEmailAddress,
} from '@/lib/communications/validation'
import { isResendConfigured, sendResendEmail } from '@/lib/communications/resend'
import { isWhatsAppCloudConfigured, sendWhatsAppCloudMessage } from '@/lib/communications/whatsapp'

const STAFF_ROLES = new Set(['owner', 'admin', 'engineer'])

export async function POST(
  req: Request,
  context: { params: Promise<{ artistId: string }> }
) {
  try {
    const { artistId } = await context.params
    const supabase = await createServerSupabaseClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const activeStudio = await getActiveStudio()
    if (!activeStudio || !STAFF_ROLES.has(activeStudio.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Only authorized studio staff can send artist communications.' },
        { status: 403 }
      )
    }

    const studioId = activeStudio.studio.id

    // Verify artist belongs to active studio
    const { data: artist, error: artistErr } = await supabase
      .from('artists')
      .select('id, name, email, phone')
      .eq('id', artistId)
      .eq('studio_id', studioId)
      .single()

    if (artistErr || !artist) {
      return NextResponse.json({ error: 'Artist not found in active studio.' }, { status: 404 })
    }

    const body = (await req.json().catch(() => null)) as {
      channel?: 'Email' | 'WhatsApp'
      recipient?: string
      subject?: string
      message?: string
      approved?: boolean
      idempotencyKey?: string
      retryInteractionId?: string
      fallbackMode?: 'whatsapp_web'
    } | null

    if (!body?.approved) {
      return NextResponse.json(
        { error: 'Explicit human approval is required before sending any message.' },
        { status: 400 }
      )
    }

    const channel = body.channel
    if (channel !== 'Email' && channel !== 'WhatsApp') {
      return NextResponse.json({ error: 'Invalid communication channel.' }, { status: 400 })
    }

    const message = body.message?.trim()
    if (!message || message.length > 4000) {
      return NextResponse.json(
        { error: 'Message body must be between 1 and 4000 characters.' },
        { status: 400 }
      )
    }

    const subject = body.subject?.trim() || null
    if (channel === 'Email' && (!subject || subject.length > 200)) {
      return NextResponse.json(
        { error: 'Email subject is required (max 200 characters).' },
        { status: 400 }
      )
    }

    const validatedRecipient =
      channel === 'Email'
        ? validateEmailAddress(body.recipient)
        : normalizeE164Phone(body.recipient)

    if (!validatedRecipient) {
      return NextResponse.json(
        {
          error:
            channel === 'Email'
              ? 'Please provide a valid recipient email address.'
              : 'Please provide a valid recipient phone number in E.164 format (e.g. +919876543210).',
        },
        { status: 400 }
      )
    }

    const idempotencyKey = body.idempotencyKey?.trim() || null

    // Handle explicit WhatsApp Web manual fallback logging (never claims Cloud API delivery)
    if (channel === 'WhatsApp' && body.fallbackMode === 'whatsapp_web') {
      const whatsappWebUrl = buildWhatsAppWebUrl(validatedRecipient, message)
      const { data: fallbackRow, error: fbErr } = await supabase
        .from('artist_interactions')
        .insert({
          studio_id: studioId,
          artist_id: artistId,
          interaction_type: 'whatsapp',
          notes: message,
          recipient: validatedRecipient,
          delivery_status: 'opened_fallback',
          provider: 'whatsapp_web',
          created_by: user.id,
        })
        .select('*')
        .single()

      if (fbErr) {
        return NextResponse.json({ error: fbErr.message }, { status: 500 })
      }

      await supabase.from('audit_logs').insert({
        studio_id: studioId,
        user_id: user.id,
        action: 'communication_whatsapp_web_opened',
        entity_type: 'artist_interaction',
        entity_id: fallbackRow.id,
        details: {
          artist_id: artistId,
          recipient: validatedRecipient,
          provider: 'whatsapp_web',
        } as Json,
      })

      return NextResponse.json({
        ok: true,
        fallbackOpened: true,
        whatsappWebUrl,
        interaction: fallbackRow,
      })
    }

    // Duplicate send check via idempotencyKey
    if (idempotencyKey && !body.retryInteractionId) {
      const { data: existing } = await supabase
        .from('artist_interactions')
        .select('*')
        .eq('studio_id', studioId)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle()

      if (existing) {
        if (existing.delivery_status === 'sent') {
          return NextResponse.json(
            {
              error: 'This approved message was already sent. Duplicate send prevented.',
              duplicate: true,
              interaction: existing,
            },
            { status: 409 }
          )
        }
      }
    }

    // Check provider availability before queuing
    if (channel === 'Email' && !isResendConfigured()) {
      return NextResponse.json(
        {
          error:
            'Email delivery is not configured (missing RESEND_API_KEY or RESEND_FROM_EMAIL).',
          providerConfigured: false,
        },
        { status: 503 }
      )
    }

    if (channel === 'WhatsApp' && !isWhatsAppCloudConfigured()) {
      const whatsappWebUrl = buildWhatsAppWebUrl(validatedRecipient, message)
      return NextResponse.json(
        {
          error:
            'WhatsApp Business Cloud API is not configured. Use "Open WhatsApp Web" to send manually.',
          providerConfigured: false,
          fallbackAvailable: true,
          whatsappWebUrl,
        },
        { status: 503 }
      )
    }

    // Create or transition queued interaction row
    let interactionId: string
    if (body.retryInteractionId) {
      const { data: existingRetry, error: retryLookupErr } = await supabase
        .from('artist_interactions')
        .select('*')
        .eq('id', body.retryInteractionId)
        .eq('studio_id', studioId)
        .eq('artist_id', artistId)
        .single()

      if (retryLookupErr || !existingRetry) {
        return NextResponse.json({ error: 'Retry interaction record not found.' }, { status: 404 })
      }
      if (existingRetry.delivery_status === 'sent') {
        return NextResponse.json(
          {
            error: 'This message has already been delivered.',
            duplicate: true,
            interaction: existingRetry,
          },
          { status: 409 }
        )
      }

      const { error: queueErr } = await supabase
        .from('artist_interactions')
        .update({
          notes: message,
          subject,
          recipient: validatedRecipient,
          delivery_status: 'queued',
          delivery_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingRetry.id)

      if (queueErr) {
        return NextResponse.json({ error: queueErr.message }, { status: 500 })
      }
      interactionId = existingRetry.id
    } else {
      const { data: inserted, error: insertErr } = await supabase
        .from('artist_interactions')
        .insert({
          studio_id: studioId,
          artist_id: artistId,
          interaction_type: channel === 'Email' ? 'email' : 'whatsapp',
          notes: message,
          subject,
          recipient: validatedRecipient,
          delivery_status: 'queued',
          provider: channel === 'Email' ? 'resend' : 'whatsapp_cloud',
          idempotency_key: idempotencyKey,
          created_by: user.id,
        })
        .select('id')
        .single()

      if (insertErr || !inserted) {
        if (insertErr?.code === '23505') {
          return NextResponse.json(
            { error: 'Duplicate send prevented for this idempotency key.', duplicate: true },
            { status: 409 }
          )
        }
        return NextResponse.json(
          { error: insertErr?.message || 'Failed to queue interaction.' },
          { status: 500 }
        )
      }
      interactionId = inserted.id
    }

    // Dispatch via configured server-side provider
    const sendResult =
      channel === 'Email'
        ? await sendResendEmail({
            to: validatedRecipient,
            subject: subject!,
            text: message,
            idempotencyKey: idempotencyKey ?? interactionId,
          })
        : await sendWhatsAppCloudMessage({
            toE164: validatedRecipient,
            message,
          })

    const nowIso = new Date().toISOString()
    const { data: updatedInteraction } = await supabase
      .from('artist_interactions')
      .update({
        delivery_status: sendResult.ok ? 'sent' : 'failed',
        provider: channel === 'Email' ? 'resend' : 'whatsapp_cloud',
        provider_message_id: sendResult.ok ? sendResult.messageId ?? null : null,
        delivery_error: sendResult.ok ? null : sendResult.error ?? 'Provider delivery failed',
        sent_at: sendResult.ok ? nowIso : null,
        updated_at: nowIso,
      })
      .eq('id', interactionId)
      .select('*')
      .single()

    await supabase.from('audit_logs').insert({
      studio_id: studioId,
      user_id: user.id,
      action: sendResult.ok ? 'communication_sent' : 'communication_failed',
      entity_type: 'artist_interaction',
      entity_id: interactionId,
      details: {
        artist_id: artistId,
        channel,
        provider: channel === 'Email' ? 'resend' : 'whatsapp_cloud',
        recipient: validatedRecipient,
        provider_message_id: sendResult.messageId ?? null,
        error: sendResult.ok ? null : sendResult.error ?? null,
      } as Json,
    })

    if (!sendResult.ok) {
      return NextResponse.json(
        {
          error: sendResult.error || 'Provider delivery failed.',
          retryable: Boolean(sendResult.retryable),
          interaction: updatedInteraction,
        },
        { status: 502 }
      )
    }

    return NextResponse.json({
      ok: true,
      interaction: updatedInteraction,
    })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to send communication.' },
      { status: 500 }
    )
  }
}
