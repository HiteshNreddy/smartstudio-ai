'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { DownloadSimple, MusicNotes, Play, SpinnerGap, Waveform } from '@phosphor-icons/react'
import { EmptyState } from '@/components/shared/empty-state'
import { PageHeader } from '@/components/shared/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getDeliverableSignedUrlAction } from '@/app/projects/actions'
import { getAudioAnalysisSignedUrlAction } from '@/app/audio-analysis/actions'
import { formatFileSize } from '@/lib/audio/analysis'
import type { AudioAnalysisRow, DeliverableRow, ProjectRow } from '@/lib/customer/portal-data'

interface CustomerMusicViewProps {
  projects: ProjectRow[]
  deliverables: DeliverableRow[]
  audioAnalyses: AudioAnalysisRow[]
}

export default function CustomerMusicView({
  projects,
  deliverables,
  audioAnalyses,
}: CustomerMusicViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [loadingFileId, setLoadingFileId] = useState<string | null>(null)
  const [previewAudio, setPreviewAudio] = useState<{
    id: string
    name: string
    url: string
  } | null>(null)

  const projectTitleById = useMemo(
    () => new Map(projects.map((p) => [p.id, p.title])),
    [projects]
  )

  const deliverableCategories = useMemo(() => {
    const types = new Set<string>()
    for (const d of deliverables) {
      if (d.deliverable_type) types.add(d.deliverable_type)
    }
    return ['all', ...Array.from(types), 'audio_analyses']
  }, [deliverables])

  const filteredDeliverables =
    categoryFilter === 'audio_analyses'
      ? []
      : categoryFilter === 'all'
        ? deliverables
        : deliverables.filter((d) => d.deliverable_type === categoryFilter)

  const filteredAnalyses =
    categoryFilter === 'all' || categoryFilter === 'audio_analyses'
      ? audioAnalyses.filter((a) => Boolean(a.storage_path))
      : []

  const handleDeliverableAccess = async (del: DeliverableRow, mode: 'preview' | 'download') => {
    setLoadingFileId(del.id)
    try {
      const res = await getDeliverableSignedUrlAction(del.storage_path)
      if (res.error || !res.signedUrl) {
        toast.error(res.error || 'Unable to generate secure download link.')
        return
      }
      if (mode === 'preview') {
        setPreviewAudio({ id: del.id, name: del.file_name, url: res.signedUrl })
      } else {
        window.open(res.signedUrl, '_blank', 'noopener,noreferrer')
      }
    } finally {
      setLoadingFileId(null)
    }
  }

  const handleAnalysisAccess = async (ana: AudioAnalysisRow, mode: 'preview' | 'download') => {
    if (!ana.storage_path) return
    setLoadingFileId(ana.id)
    try {
      const res = await getAudioAnalysisSignedUrlAction(ana.storage_path)
      if (res.error || !res.signedUrl) {
        toast.error(res.error || 'Unable to generate secure audio link.')
        return
      }
      if (mode === 'preview') {
        setPreviewAudio({ id: ana.id, name: ana.file_name, url: res.signedUrl })
      } else {
        window.open(res.signedUrl, '_blank', 'noopener,noreferrer')
      }
    } finally {
      setLoadingFileId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Music & Stems Library"
        description="Stream and download your verified masters, instrumentals, stems, and audio analysis takes via short-lived signed URLs."
      />

      {previewAudio && (
        <Card className="border-accent-500/35 bg-bg-secondary">
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-mono text-xs font-semibold text-accent-400">
                Now Playing: {previewAudio.name}
              </p>
              <Button type="button" size="xs" variant="ghost" onClick={() => setPreviewAudio(null)}>
                Close Player
              </Button>
            </div>
            <audio controls autoPlay src={previewAudio.url} className="h-10 w-full" />
          </CardContent>
        </Card>
      )}

      <Tabs value={categoryFilter} onValueChange={setCategoryFilter}>
        <TabsList className="flex h-auto flex-wrap gap-1">
          {deliverableCategories.map((cat) => (
            <TabsTrigger key={cat} value={cat} className="text-xs">
              {cat === 'all'
                ? 'All Files'
                : cat === 'audio_analyses'
                  ? 'Audio Analysis Takes'
                  : cat}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {filteredDeliverables.length === 0 && filteredAnalyses.length === 0 ? (
        <EmptyState
          icon={<MusicNotes weight="duotone" className="size-6 text-accent-400" />}
          title="No audio files available"
          description="Uploaded project deliverables and saved audio takes will appear here once your engineer uploads them."
        />
      ) : (
        <div className="space-y-3">
          {filteredDeliverables.map((del) => {
            const isAudio = del.mime_type.startsWith('audio/')
            const projectTitle = projectTitleById.get(del.project_id) || 'Studio Project'
            return (
              <Card key={del.id}>
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-text-primary">
                        {del.file_name}
                      </p>
                      <Badge variant="gold" className="text-[10px]">
                        {del.deliverable_type}
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        {del.status}
                      </Badge>
                    </div>
                    <p className="font-mono text-[11px] text-text-muted">
                      {projectTitle} · {formatFileSize(del.file_size_bytes)} · Uploaded{' '}
                      {new Date(del.created_at).toLocaleDateString('en-IN')}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {isAudio && (
                      <Button
                        type="button"
                        size="xs"
                        variant="secondary"
                        disabled={loadingFileId === del.id}
                        onClick={() => handleDeliverableAccess(del, 'preview')}
                      >
                        {loadingFileId === del.id ? (
                          <SpinnerGap className="size-3.5 animate-spin" />
                        ) : (
                          <Play className="size-3.5" />
                        )}
                        Listen
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={loadingFileId === del.id}
                      onClick={() => handleDeliverableAccess(del, 'download')}
                    >
                      <DownloadSimple className="size-3.5" />
                      Download
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )
          })}

          {filteredAnalyses.map((ana) => {
            const projectTitle = ana.project_id
              ? projectTitleById.get(ana.project_id) || 'Studio Project'
              : 'Studio Take'
            return (
              <Card key={ana.id}>
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Waveform weight="duotone" className="size-4 text-accent-400" />
                      <p className="truncate text-sm font-semibold text-text-primary">
                        {ana.file_name}
                      </p>
                      <Badge variant="info" className="text-[10px]">
                        Audio Analysis
                      </Badge>
                    </div>
                    <p className="font-mono text-[11px] text-text-muted">
                      {projectTitle} · {formatFileSize(ana.file_size_bytes)} · Peak{' '}
                      {Number(ana.true_peak_dbfs).toFixed(2)} dBFS ·{' '}
                      {new Date(ana.created_at).toLocaleDateString('en-IN')}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      disabled={loadingFileId === ana.id}
                      onClick={() => handleAnalysisAccess(ana, 'preview')}
                    >
                      <Play className="size-3.5" />
                      Listen
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={loadingFileId === ana.id}
                      onClick={() => handleAnalysisAccess(ana, 'download')}
                    >
                      <DownloadSimple className="size-3.5" />
                      Download
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
