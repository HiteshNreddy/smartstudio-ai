'use client'

import type { AiErrorCode } from '@/lib/ai/gemini-client'

export interface AiUiErrorState {
  message: string
  errorCode?: AiErrorCode | 'CRM_ERROR'
  retryable?: boolean
}

interface AiErrorBannerProps {
  titleFallback: string
  error: AiUiErrorState
  isRetrying: boolean
  onRetry: () => void
}

function getErrorPresentation(
  error: AiUiErrorState,
  titleFallback: string
): { heading: string; hint: string | null; isTransient: boolean } {
  switch (error.errorCode) {
    case 'QUOTA_EXHAUSTED':
      return {
        heading: 'Gemini API Quota Exhausted',
        hint: 'Your Gemini API quota limit has been reached. Wait for the quota window to reset or review billing/tier limits, then click Retry.',
        isTransient: false,
      }
    case 'RATE_LIMITED':
      return {
        heading: 'Temporary Rate Limit Reached',
        hint: 'Too many rapid AI requests were sent. Wait a few seconds and click Retry.',
        isTransient: true,
      }
    case 'SERVICE_OVERLOADED':
    case 'TIMEOUT':
      return {
        heading: 'Temporary High Demand — AI Service Busy',
        hint: 'Gemini is experiencing temporary high demand. Automatic retries completed; please wait a moment and click Retry.',
        isTransient: true,
      }
    case 'AUTH_ERROR':
    case 'MISSING_CONFIG':
    case 'UNSUPPORTED_MODEL':
      return {
        heading: 'AI Server Configuration Required',
        hint: 'Verify GEMINI_API_KEY and optional GEMINI_MODEL on the server environment, then click Retry.',
        isTransient: false,
      }
    default:
      return {
        heading: titleFallback,
        hint: null,
        isTransient: error.retryable ?? true,
      }
  }
}

export default function AiErrorBanner({
  titleFallback,
  error,
  isRetrying,
  onRetry,
}: AiErrorBannerProps) {
  const { heading, hint, isTransient } = getErrorPresentation(error, titleFallback)

  return (
    <div
      role="alert"
      className={`rounded-xl border p-4 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
        isTransient
          ? 'border-accent-700/40 bg-accent-700/10 text-accent-400'
          : 'border-status-error/35 bg-status-error/10 text-status-error'
      }`}
    >
      <div className="space-y-1">
        <p className="font-bold">{heading}</p>
        <p className="text-text-primary leading-relaxed">{error.message}</p>
        {hint && <p className="text-[11px] text-text-secondary leading-relaxed">{hint}</p>}
      </div>

      <button
        type="button"
        onClick={onRetry}
        disabled={isRetrying}
        className="shrink-0 rounded-lg border border-border-default bg-bg-elevated px-3.5 py-2 text-xs font-semibold text-text-primary hover:border-accent-500/50 hover:text-accent-400 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
      >
        {isRetrying ? (
          <>
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent-400 border-t-transparent" />
            Retrying...
          </>
        ) : (
          'Retry'
        )}
      </button>
    </div>
  )
}
