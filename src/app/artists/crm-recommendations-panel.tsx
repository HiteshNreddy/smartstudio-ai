'use client'

import { useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  ArrowRight,
  ArrowsClockwise,
  Database,
  Sparkle,
  SpinnerGap,
} from '@phosphor-icons/react'
import { EmptyState } from '@/components/shared/empty-state'
import { FadeIn } from '@/components/shared/motion'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { CrmRecommendationsResult, RecommendationPriority } from '@/lib/ai/crm-schemas'
import type { AiErrorCode } from '@/lib/ai/gemini-client'
import AiErrorBanner, { type AiUiErrorState } from './ai-error-banner'

interface CrmRecommendationsPanelProps {
  studioName: string
  artistsCount: number
  isConfigured: boolean
  onOpenArtist: (artistId: string, tab?: 'insights' | 'follow-up' | 'timeline') => void
}

const PRIORITY_BADGE: Record<RecommendationPriority, BadgeProps['variant']> = {
  High: 'destructive',
  Medium: 'gold',
  Low: 'default',
}

export default function CrmRecommendationsPanel({
  studioName,
  artistsCount,
  isConfigured,
  onOpenArtist,
}: CrmRecommendationsPanelProps) {
  const [result, setResult] = useState<CrmRecommendationsResult | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<AiUiErrorState | null>(null)
  const [priorityFilter, setPriorityFilter] = useState<'All' | RecommendationPriority>('All')
  const inFlightRef = useRef(false)

  const handleGenerate = async () => {
    if (inFlightRef.current || !isConfigured || artistsCount === 0) return
    inFlightRef.current = true
    setIsLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/crm/recommendations', {
        method: 'POST',
      })
      const json = (await res.json()) as {
        result?: CrmRecommendationsResult
        error?: string
        errorCode?: AiErrorCode | 'CRM_ERROR'
        retryable?: boolean
      }
      if (!res.ok || !json.result) {
        setError({
          message: json.error || 'Failed to generate AI CRM recommendations.',
          errorCode: json.errorCode,
          retryable: json.retryable,
        })
        return
      }
      setResult(json.result)
      toast.success(
        `Generated ${json.result.recommendations.length} grounded CRM recommendations`
      )
    } catch {
      setError({
        message: 'Network error while contacting AI recommendations service. Please try again.',
        retryable: true,
      })
    } finally {
      inFlightRef.current = false
      setIsLoading(false)
    }
  }

  const filteredRecommendations =
    result?.recommendations.filter((r) =>
      priorityFilter === 'All' ? true : r.priority === priorityFilter
    ) ?? []

  return (
    <FadeIn className="space-y-5">
      {/* Control Banner */}
      <Card>
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold tracking-tight text-text-primary">
                  AI CRM Recommended Actions
                </h2>
                <Badge variant="magenta">
                  <Sparkle weight="fill" className="size-3" />
                  AI Advisory
                </Badge>
              </div>
              <p className="max-w-2xl text-xs leading-relaxed text-text-secondary">
                Evaluates <strong className="text-text-primary">{studioName}</strong>&apos;s{' '}
                <span className="font-mono text-text-primary">{artistsCount}</span> registered artists
                across bookings, projects, invoices, inquiries, and logged interactions.
              </p>
            </div>

            <Button
              type="button"
              onClick={handleGenerate}
              disabled={isLoading || !isConfigured || artistsCount === 0}
              className="shrink-0"
            >
              {isLoading ? (
                <>
                  <SpinnerGap weight="bold" className="size-4 animate-spin" />
                  Evaluating CRM Pipeline...
                </>
              ) : result ? (
                <>
                  <ArrowsClockwise weight="bold" className="size-4" />
                  Refresh Recommendations
                </>
              ) : (
                <>
                  <Sparkle weight="fill" className="size-4" />
                  Generate AI Recommendations
                </>
              )}
            </Button>
          </div>

          {result && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-[11px] text-text-muted">
              <span className="font-mono">
                Generated{' '}
                {new Date(result.generatedAt).toLocaleString('en-IN', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              <span className="text-text-secondary">
                Grounded strictly in database records — verify details before client outreach
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {error && (
        <AiErrorBanner
          titleFallback="AI Recommendation Error"
          error={error}
          isRetrying={isLoading}
          onRetry={handleGenerate}
        />
      )}

      {isLoading && !result && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-5 w-36" />
                  <Skeleton className="h-5 w-24 rounded-full" />
                </div>
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-16 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {!result && !isLoading && !error && (
        <EmptyState
          icon={<Sparkle weight="duotone" className="size-6 text-rose" />}
          title="Identify Studio Opportunities & Follow-ups"
          description="Generate grounded recommendations to surface inactive artists, upcoming session check-ins, active production follow-ups, unpaid invoices, and repeat-booking candidates."
        />
      )}

      {result && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4">
              <p className="text-xs leading-relaxed text-text-primary">{result.studioSummary}</p>
              <div className="flex shrink-0 items-center gap-1 rounded-lg border border-border-subtle bg-bg-surface p-1">
                {(['All', 'High', 'Medium', 'Low'] as const).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setPriorityFilter(level)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                      priorityFilter === level
                        ? 'bg-accent-600/18 text-accent-400 border border-accent-600/35'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {level}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          {filteredRecommendations.length === 0 ? (
            <EmptyState
              title="No matching recommendations"
              description="No recommendations match the selected priority filter."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredRecommendations.map((rec, idx) => (
                <Card
                  key={`${rec.artistId}-${idx}`}
                  className="flex flex-col justify-between transition-colors hover:border-border-strong"
                >
                  <CardContent className="p-5 space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-400">
                          {rec.category}
                        </span>
                        <h3 className="mt-0.5 text-base font-semibold text-text-primary">
                          {rec.artistName}
                        </h3>
                      </div>
                      <Badge variant={PRIORITY_BADGE[rec.priority]}>
                        {rec.priority} Priority
                      </Badge>
                    </div>

                    <p className="text-xs leading-relaxed text-text-secondary">{rec.reason}</p>

                    <div className="rounded-lg border border-border-subtle bg-bg-surface/70 p-3">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                        <Database weight="duotone" className="size-3.5 text-accent-400" />
                        Verified Supporting CRM Data
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-text-primary">
                        {rec.supportingData}
                      </p>
                    </div>

                    <div className="rounded-lg border border-magenta/25 bg-magenta/8 p-3">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-rose">
                        <Sparkle weight="fill" className="size-3.5" />
                        AI Suggested Next Action
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-text-primary">
                        {rec.suggestedAction}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border-subtle pt-3">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => onOpenArtist(rec.artistId, 'follow-up')}
                      >
                        Draft Follow-up
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => onOpenArtist(rec.artistId, 'insights')}
                      >
                        Open Artist AI
                        <ArrowRight weight="bold" className="size-3.5" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {result.insufficientDataNotes.length > 0 && (
            <div className="rounded-xl border border-status-warning/30 bg-status-warning/8 p-4">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-status-warning">
                Pipeline Data Completeness Notes
              </h4>
              <ul className="mt-1.5 list-inside list-disc space-y-1 text-xs text-text-secondary">
                {result.insufficientDataNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </FadeIn>
  )
}
