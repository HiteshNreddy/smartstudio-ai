'use client'

import { ArrowsClockwise, SpinnerGap, WarningCircle } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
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
      className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border p-4 text-xs ${
        isTransient
          ? 'border-status-warning/35 bg-status-warning/10 text-status-warning'
          : 'border-status-error/35 bg-status-error/10 text-status-error'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <WarningCircle weight="fill" className="mt-0.5 size-4 shrink-0" />
        <div className="space-y-1">
          <p className="font-semibold">{heading}</p>
          <p className="leading-relaxed text-text-primary">{error.message}</p>
          {hint && <p className="text-[11px] leading-relaxed text-text-secondary">{hint}</p>}
        </div>
      </div>

      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={onRetry}
        disabled={isRetrying}
        className="shrink-0"
      >
        {isRetrying ? (
          <>
            <SpinnerGap weight="bold" className="size-3.5 animate-spin text-accent-400" />
            Retrying...
          </>
        ) : (
          <>
            <ArrowsClockwise weight="bold" className="size-3.5" />
            Retry
          </>
        )}
      </Button>
    </div>
  )
}
