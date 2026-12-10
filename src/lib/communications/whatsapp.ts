export interface WhatsAppSendResult {
  ok: boolean
  messageId?: string
  error?: string
  retryable?: boolean
}

export function isWhatsAppCloudConfigured(): boolean {
  const token = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim()
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  return Boolean(
    token &&
      phoneId &&
      !token.includes('your-') &&
      !phoneId.includes('your-')
  )
}

export async function sendWhatsAppCloudMessage(params: {
  toE164: string
  message: string
  fetchFn?: typeof fetch
  timeoutMs?: number
}): Promise<WhatsAppSendResult> {
  const token = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim()
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()

  if (!token || !phoneId || !isWhatsAppCloudConfigured()) {
    return {
      ok: false,
      error:
        'WhatsApp Cloud API is not configured (missing WHATSAPP_CLOUD_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID).',
      retryable: false,
    }
  }

  const fetchImpl = params.fetchFn ?? fetch
  const timeoutMs = params.timeoutMs ?? 10_000
  const recipientDigits = params.toE164.replace(/^\+/, '')

  try {
    const res = await fetchImpl(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipientDigits,
        type: 'text',
        text: {
          preview_url: false,
          body: params.message,
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    })

    const payload = (await res.json().catch(() => null)) as {
      messages?: Array<{ id?: string }>
      error?: { message?: string; code?: number }
    } | null

    if (!res.ok) {
      const retryable = res.status === 429 || res.status >= 500
      return {
        ok: false,
        error: payload?.error?.message || `WhatsApp Cloud API returned HTTP ${res.status}.`,
        retryable,
      }
    }

    const messageId = payload?.messages?.[0]?.id
    if (!messageId) {
      return {
        ok: false,
        error: 'WhatsApp Cloud API did not return a message ID.',
        retryable: false,
      }
    }

    return { ok: true, messageId }
  } catch (err: unknown) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError'
    return {
      ok: false,
      error: isTimeout
        ? 'WhatsApp delivery request timed out. You can safely retry.'
        : 'Network failure while contacting WhatsApp Cloud API.',
      retryable: true,
    }
  }
}
