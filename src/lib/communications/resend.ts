export interface EmailSendResult {
  ok: boolean
  messageId?: string
  error?: string
  retryable?: boolean
}

export function isResendConfigured(): boolean {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim()
  return Boolean(
    apiKey &&
      fromEmail &&
      !apiKey.includes('your-') &&
      !fromEmail.includes('yourdomain.com')
  )
}

export async function sendResendEmail(params: {
  to: string
  subject: string
  text: string
  idempotencyKey?: string
  fetchFn?: typeof fetch
  timeoutMs?: number
}): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim()

  if (!apiKey || !fromEmail || !isResendConfigured()) {
    return {
      ok: false,
      error: 'Email delivery is not configured (missing RESEND_API_KEY or RESEND_FROM_EMAIL).',
      retryable: false,
    }
  }

  const fetchImpl = params.fetchFn ?? fetch
  const timeoutMs = params.timeoutMs ?? 10_000

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    }
    if (params.idempotencyKey) {
      headers['Idempotency-Key'] = params.idempotencyKey
    }

    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        from: fromEmail,
        to: [params.to],
        subject: params.subject,
        text: params.text,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    })

    const payload = (await res.json().catch(() => null)) as {
      id?: string
      message?: string
      name?: string
    } | null

    if (!res.ok) {
      const retryable = res.status === 429 || res.status >= 500
      return {
        ok: false,
        error: payload?.message || `Email provider returned HTTP ${res.status}.`,
        retryable,
      }
    }

    if (!payload?.id) {
      return {
        ok: false,
        error: 'Email provider returned an unexpected response without a message ID.',
        retryable: false,
      }
    }

    return { ok: true, messageId: payload.id }
  } catch (err: unknown) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError'
    return {
      ok: false,
      error: isTimeout
        ? 'Email delivery request timed out. You can safely retry.'
        : 'Network failure while contacting the email provider.',
      retryable: true,
    }
  }
}
