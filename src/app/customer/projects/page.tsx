import Link from 'next/link'
import { FolderOpen, Waveform } from '@phosphor-icons/react/dist/ssr'
import { EmptyState } from '@/components/shared/empty-state'
import { PageHeader } from '@/components/shared/page-header'
import { StatusBadge } from '@/components/shared/status-badge'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { loadCustomerPortalContext } from '@/lib/customer/portal-data'
import { formatFileSize } from '@/lib/audio/analysis'

export const metadata = {
  title: 'My Projects — Client Portal',
  description: 'Track production milestones, progress, deliverables, and audio analysis reports.',
}

export default async function CustomerProjectsPage() {
  const ctx = await loadCustomerPortalContext()

  return (
    <div className="space-y-6">
      <PageHeader
        title="Production Projects"
        description="Track mixing, mastering, and recording milestones alongside linked audio deliverables."
      />

      {ctx.projects.length === 0 ? (
        <EmptyState
          icon={<FolderOpen weight="duotone" className="size-6 text-accent-400" />}
          title="No projects assigned yet"
          description="Your studio producer or engineer will link active EPs, singles, and albums here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {ctx.projects.map((project) => {
            const projectDeliverables = ctx.deliverables.filter((d) => d.project_id === project.id)
            const projectAnalyses = ctx.audioAnalyses.filter((a) => a.project_id === project.id)

            return (
              <Card key={project.id}>
                <CardContent className="space-y-4 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-text-primary">{project.title}</h2>
                      <p className="mt-0.5 text-xs text-text-muted">
                        {project.type || 'Production'} · {project.tracks || 1} tracks
                      </p>
                    </div>
                    <StatusBadge status={project.status || 'in-progress'} />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-text-secondary">Completion Progress</span>
                      <span className="font-mono font-semibold text-text-primary">
                        {project.progress ?? 0}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-elevated">
                      <div
                        className="h-full rounded-full bg-accent-400"
                        style={{ width: `${project.progress ?? 0}%` }}
                      />
                    </div>
                  </div>

                  {project.deadline && (
                    <p className="font-mono text-xs text-text-muted">
                      Target Release:{' '}
                      {new Date(project.deadline).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                  )}

                  {/* Linked Deliverables Summary */}
                  <div className="space-y-2 border-t border-border-subtle pt-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold uppercase tracking-wider text-text-tertiary">
                        Deliverables ({projectDeliverables.length})
                      </span>
                      <Link
                        href="/customer/music"
                        className="font-medium text-accent-400 hover:text-accent-300"
                      >
                        Play / Download in Music Library →
                      </Link>
                    </div>
                    {projectDeliverables.length === 0 ? (
                      <p className="text-xs text-text-muted">No deliverables uploaded yet.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {projectDeliverables.slice(0, 3).map((del) => (
                          <div
                            key={del.id}
                            className="flex items-center justify-between rounded-lg border border-border-subtle bg-bg-surface/60 px-3 py-1.5 text-xs"
                          >
                            <span className="truncate font-medium text-text-primary">
                              {del.file_name}
                            </span>
                            <span className="ml-2 shrink-0 font-mono text-[10px] text-text-muted">
                              {del.deliverable_type} · {formatFileSize(del.file_size_bytes)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Linked Audio Analysis Reports */}
                  {projectAnalyses.length > 0 && (
                    <div className="space-y-2 border-t border-border-subtle pt-3">
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                        <Waveform weight="duotone" className="size-3.5 text-accent-400" />
                        Audio Analysis Reports ({projectAnalyses.length})
                      </span>
                      <div className="space-y-1.5">
                        {projectAnalyses.map((ana) => (
                          <div
                            key={ana.id}
                            className="rounded-lg border border-border-subtle bg-bg-surface/60 p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-medium text-text-primary">
                                {ana.file_name}
                              </span>
                              <Badge
                                variant={ana.clipping_detected ? 'warning' : 'success'}
                                className="text-[10px]"
                              >
                                {ana.clipping_detected ? 'Clipping Detected' : 'Clean Headroom'}
                              </Badge>
                            </div>
                            <p className="mt-1 font-mono text-[10px] text-text-muted">
                              True Peak: {Number(ana.true_peak_dbfs).toFixed(2)} dBFS · RMS:{' '}
                              {Number(ana.broadband_rms_dbfs).toFixed(2)} dBFS ·{' '}
                              {Number(ana.duration_seconds).toFixed(1)}s
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
