'use client'

import { useCallback, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { toast } from 'sonner'
import {
  ArrowCounterClockwise,
  DownloadSimple,
  FloppyDisk,
  Info,
  Play,
  SlidersHorizontal,
  SpeakerSlash,
  SpinnerGap,
  Trash,
  UploadSimple,
  WarningCircle,
  Waveform,
  X,
} from '@phosphor-icons/react'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { EmptyState } from '@/components/shared/empty-state'
import { PageHeader } from '@/components/shared/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/input'
import { FieldLabel, FormSelect } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  analyzeMultiChannelAudio,
  formatAudioDuration,
  formatFileSize,
  SUPPORTED_AUDIO_EXTENSIONS,
  validateAudioFileMetadata,
  type MultiChannelAudioAnalysis,
} from '@/lib/audio/analysis'
import type { Database } from '@/lib/supabase/database.types'
import {
  deleteAudioAnalysisAction,
  getAudioAnalysisSignedUrlAction,
  saveAudioAnalysisWithAudioAction,
} from './actions'

type AudioAnalysisRow = Database['public']['Tables']['audio_analyses']['Row']

export interface AudioProjectOption {
  id: string
  title: string
  artists?: { name: string } | null
}

interface AudioAnalysisClientViewProps {
  studioId?: string
  studioName?: string
  userRole?: string
  projects?: AudioProjectOption[]
  savedAnalyses?: AudioAnalysisRow[]
}

export default function AudioAnalysisClientView({
  studioId,
  studioName = 'Muzico Studio',
  userRole = 'engineer',
  projects = [],
  savedAnalyses = [],
}: AudioAnalysisClientViewProps) {
  const [file, setFile] = useState<File | null>(null)
  const [isDecoding, setIsDecoding] = useState<boolean>(false)
  const [decodingStep, setDecodingStep] = useState<string>('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [validationWarnings, setValidationWarnings] = useState<string[] | null>(null)
  const [analysisResult, setAnalysisResult] = useState<MultiChannelAudioAnalysis | null>(null)
  const [isDragging, setIsDragging] = useState<boolean>(false)
  const [activeChannelTab, setActiveChannelTab] = useState<'combined' | 'per-channel'>('combined')

  // Save report dialog & history state
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [notes, setNotes] = useState<string>('')
  const [selectedProjectId, setSelectedProjectId] = useState<string>('')
  const [showSaveDialog, setShowSaveDialog] = useState<boolean>(false)
  const [historyList, setHistoryList] = useState<AudioAnalysisRow[]>(savedAnalyses)
  const [pendingDeleteAnalysis, setPendingDeleteAnalysis] = useState<AudioAnalysisRow | null>(null)
  const [isDeleting, setIsDeleting] = useState<boolean>(false)
  const [loadingUrlId, setLoadingUrlId] = useState<string | null>(null)
  const [playbackAudio, setPlaybackAudio] = useState<{
    id: string
    name: string
    url: string
  } | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)

  const processAudioFile = useCallback(async (selectedFile: File) => {
    setValidationError(null)
    setValidationWarnings(null)
    setAnalysisResult(null)

    const validation = validateAudioFileMetadata({
      name: selectedFile.name,
      size: selectedFile.size,
      type: selectedFile.type,
    })

    if (!validation.valid) {
      setValidationError(validation.error || 'Invalid audio file selected.')
      return
    }

    if (validation.warnings && validation.warnings.length > 0) {
      setValidationWarnings(validation.warnings)
    }

    setFile(selectedFile)
    setIsDecoding(true)
    setDecodingStep('Reading audio buffer from file...')

    let audioCtx: AudioContext | null = null

    try {
      const arrayBuffer = await selectedFile.arrayBuffer()
      setDecodingStep('Decoding audio stream via Web Audio API...')

      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext

      if (!AudioContextClass) {
        throw new Error('The Web Audio API is not supported in this browser environment.')
      }

      audioCtx = new AudioContextClass()
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer)

      setDecodingStep('Computing peak, RMS, crest factor, and silence heuristics...')

      const channelData: Float32Array[] = []
      for (let i = 0; i < audioBuffer.numberOfChannels; i++) {
        channelData.push(audioBuffer.getChannelData(i))
      }

      const analysis = analyzeMultiChannelAudio(
        channelData,
        audioBuffer.sampleRate,
        audioBuffer.duration,
        120
      )

      setAnalysisResult(analysis)
    } catch (err: unknown) {
      let message = 'Unable to decode the audio file.'
      if (err instanceof Error) {
        if (err.name === 'EncodingError' || err.message.includes('decodeAudioData')) {
          message =
            'Web Audio decoding failed: The file stream may be corrupted, empty, or encoded in a codec/bit-depth not supported by this browser.'
        } else {
          message = err.message
        }
      }
      setValidationError(message)
      setAnalysisResult(null)
    } finally {
      setIsDecoding(false)
      setDecodingStep('')
      if (audioCtx && audioCtx.state !== 'closed') {
        try {
          await audioCtx.close()
        } catch {
          // Ignore release errors
        }
      }
    }
  }, [])

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processAudioFile(e.dataTransfer.files[0])
    }
  }

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processAudioFile(e.target.files[0])
    }
  }

  const handleReset = () => {
    setFile(null)
    setAnalysisResult(null)
    setValidationError(null)
    setValidationWarnings(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    setSaveSuccess(null)
    setSaveError(null)
    setNotes('')
    setShowSaveDialog(false)
  }

  const handleSave = async () => {
    if (!analysisResult || !file) return
    if (!studioId) {
      const msg =
        'No active studio found. Please join or create a studio before saving reports.'
      setSaveError(msg)
      toast.error(msg)
      return
    }
    setIsSaving(true)
    setSaveError(null)
    setSaveSuccess(null)

    const fd = new FormData()
    fd.append('file', file)
    fd.append('diagnosticsPayload', JSON.stringify(analysisResult))
    if (selectedProjectId) {
      fd.append('projectId', selectedProjectId)
    }
    if (notes.trim()) {
      fd.append('notes', notes.trim())
    }

    const res = await saveAudioAnalysisWithAudioAction(fd)

    setIsSaving(false)
    if (!res.success || !res.data) {
      const err = res.error || 'Failed to save analysis report.'
      setSaveError(err)
      toast.error(err)
    } else {
      const okMsg = 'Audio file & DSP diagnostics saved to studio storage.'
      setSaveSuccess(okMsg)
      setHistoryList((prev) => [res.data!, ...prev])
      setShowSaveDialog(false)
      toast.success(okMsg)
    }
  }

  const handlePlaySavedAudio = async (item: AudioAnalysisRow) => {
    setLoadingUrlId(item.id)
    try {
      const res = await getAudioAnalysisSignedUrlAction(item.id)
      if (res.error || !res.signedUrl) {
        toast.error(res.error || 'Unable to stream saved audio.')
        return
      }
      setPlaybackAudio({ id: item.id, name: item.file_name, url: res.signedUrl })
    } finally {
      setLoadingUrlId(null)
    }
  }

  const handleDownloadSavedAudio = async (item: AudioAnalysisRow) => {
    setLoadingUrlId(item.id)
    try {
      const res = await getAudioAnalysisSignedUrlAction(item.id)
      if (res.error || !res.signedUrl) {
        toast.error(res.error || 'Unable to download saved audio.')
        return
      }
      const a = document.createElement('a')
      a.href = res.signedUrl
      a.download = item.file_name
      a.rel = 'noopener noreferrer'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    } finally {
      setLoadingUrlId(null)
    }
  }

  const confirmDeleteSavedAnalysis = async () => {
    if (!pendingDeleteAnalysis || isDeleting) return
    const target = pendingDeleteAnalysis
    setIsDeleting(true)
    try {
      const res = await deleteAudioAnalysisAction(target.id)
      setPendingDeleteAnalysis(null)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete analysis report.')
      } else {
        setHistoryList((prev) => prev.filter((item) => item.id !== target.id))
        if (playbackAudio?.id === target.id) {
          setPlaybackAudio(null)
        }
        toast.success(`Deleted "${target.file_name}"`)
      }
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audio Engineering Console"
        badge={
          <Badge variant="gold" className="font-mono">
            {studioName}
          </Badge>
        }
        description="Deterministic in-browser DSP metering for sample peak headroom, broadband RMS, crest factor, and silence heuristics."
        actions={
          <div className="flex items-center gap-2">
            {userRole && (
              <Badge variant="outline" className="capitalize font-mono">
                Role: {userRole}
              </Badge>
            )}
            {analysisResult && file && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleReset}
                >
                  <ArrowCounterClockwise className="size-3.5" />
                  Reset
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowSaveDialog(true)}
                  disabled={isSaving}
                >
                  <FloppyDisk className="size-3.5" />
                  Save Report
                </Button>
              </>
            )}
          </div>
        }
      />

      {/* Mastering Upload Dropzone */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload audio file for mix analysis"
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !isDecoding) {
            e.preventDefault()
            fileInputRef.current?.click()
          }
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !isDecoding && fileInputRef.current?.click()}
        className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/50 ${
          isDragging
            ? 'border-accent-400 bg-accent-500/10'
            : 'border-border-default bg-bg-secondary/80 hover:border-accent-500/50 hover:bg-bg-elevated/60'
        } ${isDecoding ? 'pointer-events-none cursor-not-allowed opacity-60' : ''}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={SUPPORTED_AUDIO_EXTENSIONS.join(',')}
          className="hidden"
          onChange={handleFileInputChange}
          disabled={isDecoding}
        />

        <div className="mb-3 flex size-12 items-center justify-center rounded-xl border border-accent-500/30 bg-accent-500/10 text-accent-400 transition-transform group-hover:scale-105">
          {file ? (
            <Waveform weight="duotone" className="size-6" />
          ) : (
            <UploadSimple weight="duotone" className="size-6" />
          )}
        </div>

        <h2 className="text-base font-semibold text-text-primary">
          {file ? `Loaded: ${file.name}` : 'Drop master audio file or click to load'}
        </h2>
        <p className="mt-1 max-w-md text-xs text-text-secondary">
          Client-side Web Audio analysis only — raw audio stays on your workstation (max 50 MiB).
        </p>

        <div className="mt-4 flex flex-wrap justify-center gap-1.5">
          {['WAV', 'MP3', 'FLAC', 'OGG', 'AAC'].map((fmt) => (
            <Badge key={fmt} variant="outline" className="font-mono text-[10px] text-text-muted">
              {fmt}
            </Badge>
          ))}
        </div>
      </div>

      {/* Decoding State */}
      {isDecoding && (
        <Card className="border-accent-500/30 bg-accent-500/5">
          <CardContent className="flex items-center gap-3 p-4">
            <SpinnerGap className="size-5 shrink-0 animate-spin text-accent-400" />
            <div>
              <p className="text-sm font-semibold text-text-primary">
                Processing Audio Signal...
              </p>
              <p className="mt-0.5 font-mono text-xs text-accent-300">{decodingStep}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Validation Error */}
      {validationError && (
        <Card className="border-status-error/30 bg-status-error/10">
          <CardContent className="flex items-start justify-between gap-3 p-4">
            <div className="flex items-start gap-2.5 text-xs text-status-error">
              <WarningCircle weight="fill" className="mt-0.5 size-4 shrink-0" />
              <div>
                <span className="font-semibold">Analysis Error: </span>
                <span>{validationError}</span>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Dismiss error"
              onClick={() => setValidationError(null)}
            >
              <X className="size-3.5" />
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Warnings */}
      {validationWarnings && validationWarnings.length > 0 && (
        <Card className="border-status-warning/30 bg-status-warning/10">
          <CardContent className="flex items-start gap-2.5 p-4 text-xs text-status-warning">
            <Info weight="fill" className="mt-0.5 size-4 shrink-0" />
            <div className="space-y-1">
              {validationWarnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Diagnostic Results */}
      {analysisResult && file && (
        <div className="space-y-5">
          {saveSuccess && (
            <div className="flex items-center justify-between rounded-lg border border-status-success/30 bg-status-success/10 px-4 py-2.5 text-xs text-status-success">
              <span>{saveSuccess}</span>
              <button
                type="button"
                aria-label="Dismiss message"
                onClick={() => setSaveSuccess(null)}
                className="text-status-success/80 hover:text-status-success cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}
          {saveError && (
            <div className="flex items-center justify-between rounded-lg border border-status-error/30 bg-status-error/10 px-4 py-2.5 text-xs text-status-error">
              <span>{saveError}</span>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setSaveError(null)}
                className="text-status-error/80 hover:text-status-error cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {/* File Readout Strip + Channel Mode Switcher */}
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="size-2 rounded-full bg-status-success" />
                  <h3 className="truncate text-base font-semibold text-text-primary">
                    {file.name}
                  </h3>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-text-secondary">
                  <span>
                    Size: <strong className="text-text-primary">{formatFileSize(file.size)}</strong>
                  </span>
                  <span>
                    Duration:{' '}
                    <strong className="text-text-primary">
                      {formatAudioDuration(analysisResult.durationSeconds)}
                    </strong>{' '}
                    ({analysisResult.durationSeconds}s)
                  </span>
                  <span>
                    Sample Rate:{' '}
                    <strong className="text-text-primary">
                      {analysisResult.sampleRate.toLocaleString()} Hz
                    </strong>
                  </span>
                  <span>
                    Channels:{' '}
                    <strong className="text-text-primary">
                      {analysisResult.numberOfChannels === 1
                        ? 'Mono (1ch)'
                        : `${analysisResult.numberOfChannels}ch Stereo`}
                    </strong>
                  </span>
                </div>
              </div>

              {analysisResult.numberOfChannels > 1 && (
                <Tabs
                  value={activeChannelTab}
                  onValueChange={(v) => setActiveChannelTab(v as 'combined' | 'per-channel')}
                >
                  <TabsList>
                    <TabsTrigger value="combined">Combined Master</TabsTrigger>
                    <TabsTrigger value="per-channel">Channel Breakdown</TabsTrigger>
                  </TabsList>
                </Tabs>
              )}
            </CardContent>
          </Card>

          {/* Calibrated Waveform Contour Display */}
          <Card>
            <CardContent className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-tertiary">
                  <SlidersHorizontal className="size-3.5 text-accent-400" />
                  Dynamic Waveform Contour (Peak Normalized)
                </span>
                <span className="font-mono text-[11px] text-text-muted">
                  Red bars indicate near-full-scale amplitude (≥ 0.9999)
                </span>
              </div>

              <div className="flex h-28 w-full items-center rounded-lg border border-border-default bg-bg-primary p-2.5">
                <svg className="h-full w-full" preserveAspectRatio="none" viewBox="0 0 120 100">
                  {analysisResult.waveformPeaks.map((peak, idx) => {
                    const barHeight = Math.max(3, peak * 90)
                    const y = 50 - barHeight / 2
                    const isClipping = peak >= 0.9999
                    const isHigh = peak >= 0.89

                    return (
                      <rect
                        key={idx}
                        x={idx}
                        y={y}
                        width={0.75}
                        height={barHeight}
                        rx={0.3}
                        fill={isClipping ? '#D64040' : isHigh ? '#F8AF0D' : '#F2BA49'}
                        opacity={isClipping ? 1.0 : isHigh ? 0.9 : 0.75}
                      />
                    )
                  })}
                </svg>
              </div>
            </CardContent>
          </Card>

          {/* Primary Telemetry Grid */}
          {activeChannelTab === 'combined' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {/* Sample Peak */}
              <Card>
                <CardContent className="flex h-full flex-col justify-between p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                        Sample Peak
                      </span>
                      <Badge
                        variant={
                          analysisResult.combinedMetrics.samplePeakDbfs >= 0.0
                            ? 'destructive'
                            : analysisResult.combinedMetrics.samplePeakDbfs >= -0.5
                            ? 'warning'
                            : 'gold'
                        }
                        className="text-[10px]"
                      >
                        {analysisResult.combinedMetrics.samplePeakDbfs >= 0.0
                          ? '0 dBFS Hit'
                          : analysisResult.combinedMetrics.samplePeakDbfs >= -0.5
                          ? 'Near Ceiling'
                          : 'Clean Headroom'}
                      </Badge>
                    </div>
                    <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-text-primary">
                      {analysisResult.combinedMetrics.samplePeakDbfs.toFixed(2)}{' '}
                      <span className="text-xs font-normal text-text-secondary">dBFS</span>
                    </p>
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-text-secondary">
                    Discrete peak sample value (not inter-sample True Peak).
                  </p>
                </CardContent>
              </Card>

              {/* Broadband RMS */}
              <Card>
                <CardContent className="flex h-full flex-col justify-between p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                        Broadband RMS
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        Unweighted
                      </Badge>
                    </div>
                    <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-text-primary">
                      {analysisResult.combinedMetrics.broadbandRmsDbfs.toFixed(2)}{' '}
                      <span className="text-xs font-normal text-text-secondary">dBFS</span>
                    </p>
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-text-secondary">
                    Full-spectrum root mean square amplitude (not K-weighted LUFS).
                  </p>
                </CardContent>
              </Card>

              {/* Crest Factor */}
              <Card>
                <CardContent className="flex h-full flex-col justify-between p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                        Crest Factor
                      </span>
                      <Badge
                        variant={
                          analysisResult.combinedMetrics.crestFactorDb >= 14
                            ? 'info'
                            : analysisResult.combinedMetrics.crestFactorDb >= 8
                            ? 'magenta'
                            : 'warning'
                        }
                        className="text-[10px]"
                      >
                        {analysisResult.combinedMetrics.crestFactorDb >= 14
                          ? 'High Dynamic'
                          : analysisResult.combinedMetrics.crestFactorDb >= 8
                          ? 'Commercial Mix'
                          : 'Heavily Limited'}
                      </Badge>
                    </div>
                    <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-text-primary">
                      {analysisResult.combinedMetrics.crestFactorDb.toFixed(2)}{' '}
                      <span className="text-xs font-normal text-text-secondary">dB</span>
                    </p>
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-text-secondary">
                    Dynamic range headroom ratio (Peak dBFS − RMS dBFS).
                  </p>
                </CardContent>
              </Card>

              {/* Near Full Scale */}
              <Card>
                <CardContent className="flex h-full flex-col justify-between p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                        Near Full-Scale
                      </span>
                      <Badge
                        variant={
                          analysisResult.combinedMetrics.isNearFullScaleDetected
                            ? 'destructive'
                            : 'success'
                        }
                        className="text-[10px]"
                      >
                        {analysisResult.combinedMetrics.isNearFullScaleDetected
                          ? 'Detected'
                          : 'Clean'}
                      </Badge>
                    </div>
                    <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-text-primary">
                      {analysisResult.combinedMetrics.nearFullScaleSampleCount.toLocaleString()}{' '}
                      <span className="text-xs font-normal text-text-secondary">
                        ({analysisResult.combinedMetrics.nearFullScaleRatio.toFixed(4)}%)
                      </span>
                    </p>
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-text-secondary">
                    Samples at |x| ≥ 0.9999 diagnostic threshold.
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Per-Channel Breakdown */}
          {activeChannelTab === 'per-channel' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {analysisResult.channelAnalyses.map((ch, idx) => (
                <Card key={idx}>
                  <CardContent className="space-y-4 p-5">
                    <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                      <h3 className="text-sm font-semibold text-text-primary">
                        {idx === 0 ? 'Left Channel (Ch 1)' : 'Right Channel (Ch 2)'}
                      </h3>
                      <span className="font-mono text-xs text-accent-400">
                        Peak: {ch.metrics.samplePeakDbfs.toFixed(2)} dBFS
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg border border-border-subtle bg-bg-surface p-3">
                        <span className="block text-text-tertiary">Sample Peak</span>
                        <strong className="mt-1 block font-mono text-sm tabular-nums text-text-primary">
                          {ch.metrics.samplePeakDbfs.toFixed(2)} dBFS
                        </strong>
                      </div>
                      <div className="rounded-lg border border-border-subtle bg-bg-surface p-3">
                        <span className="block text-text-tertiary">Broadband RMS</span>
                        <strong className="mt-1 block font-mono text-sm tabular-nums text-text-primary">
                          {ch.metrics.broadbandRmsDbfs.toFixed(2)} dBFS
                        </strong>
                      </div>
                      <div className="rounded-lg border border-border-subtle bg-bg-surface p-3">
                        <span className="block text-text-tertiary">Crest Factor</span>
                        <strong className="mt-1 block font-mono text-sm tabular-nums text-text-primary">
                          {ch.metrics.crestFactorDb.toFixed(2)} dB
                        </strong>
                      </div>
                      <div className="rounded-lg border border-border-subtle bg-bg-surface p-3">
                        <span className="block text-text-tertiary">Near-Full-Scale</span>
                        <strong
                          className={`mt-1 block font-mono text-sm tabular-nums ${
                            ch.metrics.isNearFullScaleDetected
                              ? 'text-status-error'
                              : 'text-accent-400'
                          }`}
                        >
                          {ch.metrics.nearFullScaleSampleCount.toLocaleString()}
                        </strong>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* Silence Inspection */}
          <Card>
            <CardContent className="p-5">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                <SpeakerSlash weight="duotone" className="size-4 text-accent-400" />
                Low-Level Audio & Silence Inspection (Heuristic)
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                Detects continuous regions below −60 dBFS for at least 500 ms to flag extended fades,
                blank intro gaps, or trailing outro tails.
              </p>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-border-subtle bg-bg-surface p-3 text-xs">
                  <span className="block text-text-tertiary">Leading Silence (Start)</span>
                  <strong className="mt-1 block font-mono text-sm tabular-nums text-text-primary">
                    {analysisResult.combinedMetrics.leadingSilenceSeconds.toFixed(2)} s
                  </strong>
                </div>
                <div className="rounded-lg border border-border-subtle bg-bg-surface p-3 text-xs">
                  <span className="block text-text-tertiary">Trailing Silence (Outro)</span>
                  <strong className="mt-1 block font-mono text-sm tabular-nums text-text-primary">
                    {analysisResult.combinedMetrics.trailingSilenceSeconds.toFixed(2)} s
                  </strong>
                </div>
                <div className="rounded-lg border border-border-subtle bg-bg-surface p-3 text-xs">
                  <span className="block text-text-tertiary">Total Low-Level Duration</span>
                  <strong className="mt-1 block font-mono text-sm tabular-nums text-text-primary">
                    {analysisResult.combinedMetrics.totalLowLevelSeconds.toFixed(2)} s
                  </strong>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Engineering Standards Disclosure */}
          <Card className="bg-bg-surface/60">
            <CardContent className="space-y-2 p-4 text-xs leading-relaxed text-text-secondary">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-text-primary">
                Audio Engineering Standards & Limitations
              </h4>
              <p>
                • <strong className="text-text-primary">Sample Peak vs. True Peak:</strong>{' '}
                Displays discrete sample peak (20 · log10 max |sample|), without 4× oversampling
                interpolation required for ITU-R BS.1770 dBTP.
              </p>
              <p>
                • <strong className="text-text-primary">Broadband RMS vs. Integrated LUFS:</strong>{' '}
                Unweighted full-spectrum RMS, without K-weighting filters or silence gating defined
                by EBU R128.
              </p>
              <p>
                • <strong className="text-text-primary">Near-Full-Scale Indicator:</strong> Diagnostic
                ceiling flag for samples with |sample| ≥ 0.9999.
              </p>
              <p>
                • <strong className="text-text-primary">Browser Decoding:</strong> Performed via native
                Web Audio API; codec coverage depends on host OS decoders.
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Saved Studio Audio Analyses History */}
      <div className="border-t border-border-subtle pt-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">
              Saved Audio Analysis Reports
            </h2>
            <p className="mt-0.5 text-xs text-text-muted">
              Persisted DSP diagnostics and private audio files stored for {studioName}.
            </p>
          </div>
          <Badge variant="outline" className="font-mono">
            {historyList.length} Saved
          </Badge>
        </div>

        {playbackAudio && (
          <Card className="border-accent-500/30 bg-bg-surface">
            <CardContent className="p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="truncate font-mono text-xs text-accent-400">
                  Streaming: {playbackAudio.name}
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Close player"
                  onClick={() => setPlaybackAudio(null)}
                >
                  <X className="size-3.5" />
                </Button>
              </div>
              <audio controls src={playbackAudio.url} className="h-9 w-full" />
            </CardContent>
          </Card>
        )}

        {historyList.length === 0 ? (
          <EmptyState
            icon={<Waveform weight="duotone" className="size-6 text-accent-400" />}
            title="No saved audio reports yet"
            description="Analyze a mix above and save the report to store both DSP metrics and the source audio file."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {historyList.map((item) => {
              const linkedProject = projects.find((p) => p.id === item.project_id)
              return (
                <Card key={item.id}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-text-primary">
                          {item.file_name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-text-muted">
                          {formatAudioDuration(Number(item.duration_seconds))} ·{' '}
                          {item.sample_rate.toLocaleString()} Hz · {formatFileSize(item.file_size_bytes)}
                        </p>
                      </div>
                      {linkedProject ? (
                        <Badge variant="gold" className="shrink-0 text-[10px]">
                          {linkedProject.title}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="shrink-0 text-[10px]">
                          Studio Library
                        </Badge>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-border-subtle bg-bg-surface p-2.5 font-mono text-[11px]">
                      <div>
                        <span className="block text-[10px] text-text-muted">Peak</span>
                        <span className="text-text-primary">{Number(item.sample_peak_dbfs).toFixed(2)} dBFS</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-text-muted">RMS</span>
                        <span className="text-text-primary">{Number(item.broadband_rms_dbfs).toFixed(2)} dBFS</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-text-muted">Crest</span>
                        <span className="text-text-primary">{Number(item.crest_factor_db).toFixed(2)} dB</span>
                      </div>
                    </div>

                    {item.notes && (
                      <p className="text-xs text-text-secondary">{item.notes}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3">
                      <span className="font-mono text-[10px] text-text-muted">
                        {new Date(item.created_at).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {item.storage_path ? (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              disabled={loadingUrlId === item.id}
                              onClick={() => handlePlaySavedAudio(item)}
                            >
                              <Play className="size-3.5" />
                              Play
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              disabled={loadingUrlId === item.id}
                              onClick={() => handleDownloadSavedAudio(item)}
                            >
                              <DownloadSimple className="size-3.5" />
                              Download
                            </Button>
                          </>
                        ) : (
                          <span className="font-mono text-[10px] text-text-muted">Metrics only</span>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Delete ${item.file_name}`}
                          onClick={() => setPendingDeleteAnalysis(item)}
                          className="text-text-muted hover:text-status-error"
                        >
                          <Trash className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </div>

   

      {/* Save Diagnostics Dialog */}
      <Dialog open={showSaveDialog} onOpenChange={setShowSaveDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Save Audio Diagnostics & File</DialogTitle>
            <DialogDescription>
              Upload this audio file to private storage for <strong>{studioName}</strong> alongside
              its DSP metrics.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 space-y-3">
            {!studioId && (
              <div className="rounded-lg border border-status-warning/30 bg-status-warning/10 p-3 text-xs text-status-warning">
                No active studio found. Please join or create a studio before saving reports.
              </div>
            )}

            <div>
              <FieldLabel htmlFor="audio-project">Link to Project (Optional)</FieldLabel>
              <FormSelect
                id="audio-project"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
              >
                <option value="">Studio library only (not linked to client project)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                    {p.artists?.name ? ` — ${p.artists.name}` : ''}
                  </option>
                ))}
              </FormSelect>
            </div>

            <div>
              <FieldLabel htmlFor="audio-notes">Engineer Notes (Optional)</FieldLabel>
              <Textarea
                id="audio-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Master vocal bus punch check, mix revision 2 notes..."
                maxLength={500}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setShowSaveDialog(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={isSaving || !studioId}
            >
              {isSaving ? 'Uploading & Saving...' : 'Confirm Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pendingDeleteAnalysis !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteAnalysis(null)
        }}
        title={`Delete analysis "${pendingDeleteAnalysis?.file_name ?? ''}"?`}
        description="This permanently removes the saved DSP report and its private stored audio file."
        confirmLabel="Delete Report"
        isPending={isDeleting}
        onConfirm={confirmDeleteSavedAnalysis}
      />
    </div>
  )
}
