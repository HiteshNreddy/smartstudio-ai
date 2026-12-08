export type AiErrorCode =
  | 'MISSING_CONFIG'
  | 'AUTH_ERROR'
  | 'UNSUPPORTED_MODEL'
  | 'MALFORMED_REQUEST'
  | 'QUOTA_EXHAUSTED'
  | 'RATE_LIMITED'
  | 'SERVICE_OVERLOADED'
  | 'TIMEOUT'
  | 'UPSTREAM_ERROR'
  | 'INVALID_RESPONSE'

export class AiProviderConfigError extends Error {
  public readonly errorCode: AiErrorCode = 'MISSING_CONFIG'
  public readonly retryable = false

  constructor(message: string) {
    super(message)
    this.name = 'AiProviderConfigError'
  }
}

export class AiProviderUpstreamError extends Error {
  public readonly statusCode: number
  public readonly errorCode: AiErrorCode
  public readonly retryable: boolean
  public readonly retryAfterMs?: number

  constructor(
    message: string,
    statusCode = 502,
    errorCode: AiErrorCode = 'UPSTREAM_ERROR',
    retryable = false,
    retryAfterMs?: number
  ) {
    super(message)
    this.name = 'AiProviderUpstreamError'
    this.statusCode = statusCode
    this.errorCode = errorCode
    this.retryable = retryable
    this.retryAfterMs = retryAfterMs
  }
}

export class AiResponseValidationError extends Error {
  public readonly errorCode: AiErrorCode = 'INVALID_RESPONSE'
  public readonly retryable = true

  constructor(message: string) {
    super(message)
    this.name = 'AiResponseValidationError'
  }
}

export interface GeminiGenerationOptions {
  prompt: string
  temperature?: number
  timeoutMs?: number
  apiKey?: string
  model?: string
  maxRetries?: number
  baseBackoffMs?: number
  maxBackoffMs?: number
  maxRetryAfterMs?: number
  fetchImpl?: typeof fetch
  sleepImpl?: (ms: number) => Promise<void>
  randomImpl?: () => number
  nowImpl?: () => number
}

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'
const DEFAULT_TIMEOUT_MS = 25000
const DEFAULT_MAX_RETRIES = 2
const DEFAULT_BASE_BACKOFF_MS = 600
const DEFAULT_MAX_BACKOFF_MS = 6000
const DEFAULT_MAX_RETRY_AFTER_MS = 10000

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

interface GeminiErrorBody {
  error?: {
    code?: number
    message?: string
    status?: string
    details?: Array<{
      reason?: string
      domain?: string
      metadata?: Record<string, string>
      violations?: Array<{ quotaId?: string; quotaMetric?: string }>
    }>
  }
}

/**
 * Parses an HTTP Retry-After header (either integer seconds or HTTP-date) into milliseconds.
 * Returns undefined if absent or invalid.
 */
export function parseRetryAfterHeaderMs(
  headerValue: string | null | undefined,
  nowMs = Date.now()
): number | undefined {
  if (!headerValue) return undefined
  const trimmed = headerValue.trim()
  if (!trimmed) return undefined

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed)
    if (!Number.isFinite(seconds) || seconds < 0) return undefined
    return Math.round(seconds * 1000)
  }

  const targetMs = Date.parse(trimmed)
  if (Number.isNaN(targetMs)) return undefined
  return Math.max(0, targetMs - nowMs)
}

/**
 * Computes exponential backoff with full/decorrelated jitter, respecting Retry-After when present.
 */
export function computeRetryDelayMs(params: {
  attempt: number
  baseBackoffMs: number
  maxBackoffMs: number
  retryAfterMs?: number
  randomFn?: () => number
}): number {
  const randomFn = params.randomFn ?? Math.random
  const exponential = Math.min(
    params.maxBackoffMs,
    params.baseBackoffMs * Math.pow(2, params.attempt)
  )
  const jitter = Math.round(exponential * 0.5 * Math.min(1, Math.max(0, randomFn())))
  const backoffWithJitter = Math.min(params.maxBackoffMs, exponential + jitter)

  if (typeof params.retryAfterMs === 'number' && Number.isFinite(params.retryAfterMs)) {
    return Math.max(params.retryAfterMs, backoffWithJitter)
  }

  return backoffWithJitter
}

function classifyHttpError(
  status: number,
  body: GeminiErrorBody | null,
  retryAfterMs: number | undefined
): AiProviderUpstreamError {
  const rawMessage = (body?.error?.message || '').toLowerCase()
  const rawStatus = (body?.error?.status || '').toUpperCase()
  const detailsStr = JSON.stringify(body?.error?.details || []).toLowerCase()

  // Invalid API key / auth failure — never retry
  if (
    status === 401 ||
    status === 403 ||
    rawMessage.includes('api key not valid') ||
    rawMessage.includes('api_key_invalid') ||
    detailsStr.includes('api_key_invalid')
  ) {
    return new AiProviderUpstreamError(
      'AI service authentication failed on the server. Please verify the Gemini API key configuration.',
      503,
      'AUTH_ERROR',
      false
    )
  }

  // Unsupported or unknown model — never retry
  if (
    status === 404 ||
    ((status === 400 || rawStatus === 'NOT_FOUND') &&
      (rawMessage.includes('model') || rawMessage.includes('not found') || rawMessage.includes('unsupported')))
  ) {
    return new AiProviderUpstreamError(
      'The configured Gemini model is unavailable or unsupported. Please verify the server model setting.',
      503,
      'UNSUPPORTED_MODEL',
      false
    )
  }

  // Malformed request — never retry
  if (status === 400) {
    return new AiProviderUpstreamError(
      'The AI request could not be processed due to an invalid request payload.',
      400,
      'MALFORMED_REQUEST',
      false
    )
  }

  // HTTP 429: Distinguish exhausted quota vs transient rate limit spike
  if (status === 429 || rawStatus === 'RESOURCE_EXHAUSTED') {
    const isQuotaExhausted =
      rawMessage.includes('exceeded your current quota') ||
      rawMessage.includes('quota exceeded') ||
      rawMessage.includes('billing') ||
      rawMessage.includes('limit: 0') ||
      detailsStr.includes('perday') ||
      detailsStr.includes('free_tier')

    if (isQuotaExhausted) {
      return new AiProviderUpstreamError(
        'Gemini API quota is currently exhausted. Please wait for your quota to reset or check your API plan, then retry.',
        429,
        'QUOTA_EXHAUSTED',
        false,
        retryAfterMs
      )
    }

    return new AiProviderUpstreamError(
      'Gemini AI rate limit reached due to high request volume. Please wait a few seconds and try again.',
      429,
      'RATE_LIMITED',
      true,
      retryAfterMs
    )
  }

  // HTTP 503: Temporary high demand / service overload — retryable
  if (status === 503 || rawStatus === 'UNAVAILABLE') {
    return new AiProviderUpstreamError(
      'Gemini AI is experiencing temporary high demand. Please wait a moment and click Retry.',
      503,
      'SERVICE_OVERLOADED',
      true,
      retryAfterMs
    )
  }

  // Other server errors (500, 502, 504)
  if (status >= 500) {
    return new AiProviderUpstreamError(
      'The AI service is temporarily unavailable. Please wait a moment and click Retry.',
      503,
      'UPSTREAM_ERROR',
      true,
      retryAfterMs
    )
  }

  return new AiProviderUpstreamError(
    'Unable to complete the AI request right now. Please try again.',
    502,
    'UPSTREAM_ERROR',
    false
  )
}

/**
 * Invokes Google Gemini REST API strictly on the server side.
 * Credentials are read from environment variables and sent via header (never query string).
 * Retries only transient 429 rate limits and 5xx/503 overloads with exponential backoff + jitter
 * while respecting Retry-After headers. Raw provider errors and keys are never leaked.
 */
export async function generateGeminiJsonText(options: GeminiGenerationOptions): Promise<string> {
  if (typeof window !== 'undefined') {
    throw new AiProviderConfigError('AI provider calls are restricted to server-side execution.')
  }

  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY)?.trim()
  if (!apiKey) {
    throw new AiProviderConfigError(
      'AI features require GEMINI_API_KEY to be configured in server environment variables.'
    )
  }

  const model = (options.model ?? process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL).trim()
  const fetchFn = options.fetchImpl ?? fetch
  const sleepFn = options.sleepImpl ?? defaultSleep
  const randomFn = options.randomImpl ?? Math.random
  const nowFn = options.nowImpl ?? Date.now
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxRetries = Math.min(2, Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES))
  const baseBackoffMs = options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS
  const maxBackoffMs = options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS
  const maxRetryAfterMs = options.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  const requestBody = JSON.stringify({
    contents: [
      {
        role: 'user',
        parts: [{ text: options.prompt }],
      },
    ],
    generationConfig: {
      temperature: options.temperature ?? 0.25,
      responseMimeType: 'application/json',
    },
  })

  let lastError: AiProviderUpstreamError | null = null

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    try {
      const response = await fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: requestBody,
        signal: controller.signal,
      })

      if (!response.ok) {
        let parsedBody: GeminiErrorBody | null = null
        try {
          parsedBody = (await response.json()) as GeminiErrorBody
        } catch {
          parsedBody = null
        }

        const retryAfterMs = parseRetryAfterHeaderMs(
          response.headers?.get?.('retry-after'),
          nowFn()
        )

        const classified = classifyHttpError(response.status, parsedBody, retryAfterMs)
        lastError = classified

        const hasRetriesRemaining = attempt < maxRetries
        const retryAfterWithinBudget =
          typeof retryAfterMs !== 'number' || retryAfterMs <= maxRetryAfterMs

        if (classified.retryable && hasRetriesRemaining && retryAfterWithinBudget) {
          const delayMs = computeRetryDelayMs({
            attempt,
            baseBackoffMs,
            maxBackoffMs,
            retryAfterMs,
            randomFn,
          })
          clearTimeout(timer)
          await sleepFn(delayMs)
          continue
        }

        throw classified
      }

      const payload = (await response.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string }>
          }
          finishReason?: string
        }>
      }

      const text = payload?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? '')
        .join('')
        .trim()

      if (!text) {
        throw new AiProviderUpstreamError(
          'The AI service returned an empty response. Please click Retry.',
          502,
          'INVALID_RESPONSE',
          false
        )
      }

      return text
    } catch (err: unknown) {
      if (err instanceof AiProviderConfigError) {
        throw err
      }
      if (err instanceof AiProviderUpstreamError) {
        throw err
      }

      if (err instanceof Error && err.name === 'AbortError') {
        const timeoutErr = new AiProviderUpstreamError(
          'The AI request timed out due to temporary high demand. Please click Retry.',
          504,
          'TIMEOUT',
          true
        )
        lastError = timeoutErr
        if (attempt < maxRetries) {
          const delayMs = computeRetryDelayMs({
            attempt,
            baseBackoffMs,
            maxBackoffMs,
            randomFn,
          })
          clearTimeout(timer)
          await sleepFn(delayMs)
          continue
        }
        throw timeoutErr
      }

      const networkErr = new AiProviderUpstreamError(
        'Unable to reach the AI service right now. Please wait a moment and try again.',
        503,
        'SERVICE_OVERLOADED',
        true
      )
      lastError = networkErr
      if (attempt < maxRetries) {
        const delayMs = computeRetryDelayMs({
          attempt,
          baseBackoffMs,
          maxBackoffMs,
          randomFn,
        })
        clearTimeout(timer)
        await sleepFn(delayMs)
        continue
      }
      throw networkErr
    } finally {
      clearTimeout(timer)
    }
  }

  throw (
    lastError ??
    new AiProviderUpstreamError(
      'The AI service is temporarily unavailable. Please try again.',
      503,
      'SERVICE_OVERLOADED',
      true
    )
  )
}
