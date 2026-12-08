'use client'

import { useRef, useState } from 'react'
import type { CrmRecommendationsResult, RecommendationPriority } from '@/lib/ai/crm-schemas'
import type { AiErrorCode } from '@/lib/ai/gemini-client'
import AiErrorBanner, { type AiUiErrorState } from './ai-error-banner'

interface CrmRecommendationsPanelProps {
  studioName: string
  artistsCount: number
  isConfigured: boolean
  onOpenArtist: (artistId: string, tab?: 'insights' | 'follow-up' | 'timeline') => void
}

const PRIORITY_STYLES: Record<RecommendationPriority, string> = {
  High: 'bg-status-error/15 text-status-error border-status-error/40',
  Medium: 'bg-accent-700/20 text-accent-400 border-accent-700/40',
  Low: 'bg-accent-800/20 text-text-warm border-accent-800/40',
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
    <div className="space-y-5 animate-fade-in">
      {/* Control Banner */}
      <div className="glass-card rounded-2xl border border-border-default p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-text-primary">
                AI CRM Recommended Actions
              </h2>
              <span className="rounded-full border border-magenta/30 bg-magenta/15 px-2.5 py-0.5 text-[10px] font-semibold text-rose">
                Studio Intelligence
              </span>
            </div>
            <p className="mt-1 text-xs text-text-secondary max-w-2xl leading-relaxed">
              Scans <strong className="text-text-primary">{studioName}</strong>&apos;s{' '}
              {artistsCount} registered artists across bookings, projects, invoices, access
              inquiries, and interaction logs to prioritize follow-ups and studio opportunities.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={isLoading || !isConfigured || artistsCount === 0}
            className="shrink-0 rounded-lg bg-accent-600 px-4 py-2.5 text-xs font-semibold text-bg-primary hover:bg-accent-500 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {isLoading ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-bg-primary border-t-transparent" />
                Evaluating CRM Pipeline...
              </>
            ) : result ? (
              'Refresh AI Recommendations'
            ) : (
              'Generate AI Recommendations'
            )}
          </button>
        </div>

        {result && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-[11px] text-text-tertiary">
            <span>
              Generated at{' '}
              {new Date(result.generatedAt).toLocaleString('en-IN', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
            <span className="text-text-warm">
              Recommendations are grounded strictly in CRM records — no fabricated scores
            </span>
          </div>
        )}
      </div>

      {error && (
        <AiErrorBanner
          titleFallback="AI Recommendation Error"
          error={error}
          isRetrying={isLoading}
          onRetry={handleGenerate}
        />
      )}

      {!result && !isLoading && !error && (
        <div className="glass-card rounded-2xl border border-dashed border-border-default p-12 text-center">
          <h3 className="text-base font-semibold text-text-primary">
            Identify Studio Opportunities & Follow-ups
          </h3>
          <p className="mx-auto mt-1.5 max-w-lg text-xs text-text-secondary leading-relaxed">
            Click <strong className="text-accent-400">Generate AI Recommendations</strong> to surface
            inactive clients, upcoming session check-ins, active projects needing updates, pending
            inquiries, unpaid invoices, and repeat-booking candidates.
          </p>
        </div>
      )}

      {result && (
        <div className="space-y-4">
          {/* Studio Summary & Filter Bar */}
          <div className="glass-card rounded-xl border border-border-subtle p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-xs text-text-primary leading-relaxed">{result.studioSummary}</p>
            <div className="flex shrink-0 items-center gap-1.5">
              {(['All', 'High', 'Medium', 'Low'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setPriorityFilter(level)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer border ${
                    priorityFilter === level
                      ? 'bg-accent-600/20 text-accent-400 border-accent-600/40'
                      : 'bg-bg-elevated text-text-secondary border-border-default hover:text-text-primary'
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>

          {filteredRecommendations.length === 0 ? (
            <div className="glass-card rounded-xl border border-border-subtle p-8 text-center text-xs text-text-secondary">
              No recommendations match the selected priority filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredRecommendations.map((rec, idx) => (
                <div
                  key={`${rec.artistId}-${idx}`}
                  className="glass-card rounded-xl border border-border-default p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-accent-400">
                          {rec.category}
                        </span>
                        <h3 className="text-base font-bold text-text-primary">{rec.artistName}</h3>
                      </div>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          PRIORITY_STYLES[rec.priority]
                        }`}
                      >
                        {rec.priority} Priority
                      </span>
                    </div>

                    <p className="text-xs text-text-primary leading-relaxed">{rec.reason}</p>

                    <div className="rounded-lg border border-border-subtle bg-bg-primary/70 p-3">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary block">
                        Supporting CRM Data
                      </span>
                      <p className="mt-1 text-xs text-text-warm leading-relaxed">
                        {rec.supportingData}
                      </p>
                    </div>

                    <div className="rounded-lg border border-accent-600/25 bg-accent-600/5 p-3">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-accent-400 block">
                        Suggested Next Action
                      </span>
                      <p className="mt-1 text-xs text-text-primary leading-relaxed">
                        {rec.suggestedAction}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border-subtle pt-3">
                    <button
                      type="button"
                      onClick={() => onOpenArtist(rec.artistId, 'follow-up')}
                      className="rounded-lg border border-border-default bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-primary hover:border-accent-500/40 cursor-pointer"
                    >
                      Draft Follow-up
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenArtist(rec.artistId, 'insights')}
                      className="rounded-lg bg-accent-600 px-3 py-1.5 text-xs font-semibold text-bg-primary hover:bg-accent-500 cursor-pointer"
                    >
                      Open Artist AI →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {result.insufficientDataNotes.length > 0 && (
            <div className="rounded-xl border border-accent-700/30 bg-accent-700/10 p-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-accent-400">
                Pipeline Data Completeness Notes
              </h4>
              <ul className="mt-1.5 space-y-1 text-xs text-text-warm list-disc list-inside">
                {result.insufficientDataNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
