export const MAX_DELIVERABLE_BYTES = 100 * 1024 * 1024 // 100 MB
export const MAX_AUDIO_ANALYSIS_BYTES = 50 * 1024 * 1024 // 50 MiB

export const ALLOWED_DELIVERABLE_MIME_TYPES = [
  'audio/wav',
  'audio/x-wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/flac',
  'audio/aac',
  'application/zip',
  'application/x-zip-compressed',
] as const

export const ALLOWED_AUDIO_STORAGE_MIME_TYPES = [
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mpeg',
  'audio/mp3',
  'audio/flac',
  'audio/x-flac',
  'audio/ogg',
  'audio/aac',
  'audio/mp4',
  'audio/x-m4a',
  'audio/webm',
] as const

const DELIVERABLE_EXTENSIONS = ['.wav', '.mp3', '.flac', '.aac', '.zip'] as const
const AUDIO_EXTENSIONS = ['.wav', '.mp3', '.flac', '.ogg', '.aac', '.m4a', '.webm'] as const

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function sanitizeStorageFileName(fileName: string): string {
  const cleaned = fileName.trim().replace(/[^a-zA-Z0-9._-]/g, '_')
  return cleaned.length > 0 ? cleaned.slice(0, 120) : 'audio-file'
}

export function buildDeliverableStoragePath(
  studioId: string,
  projectId: string,
  fileName: string,
  uniqueId: string
): string {
  return `${studioId}/${projectId}/${uniqueId}-${sanitizeStorageFileName(fileName)}`
}

export function buildAudioAnalysisStoragePath(
  studioId: string,
  analysisId: string,
  fileName: string
): string {
  return `${studioId}/${analysisId}-${sanitizeStorageFileName(fileName)}`
}

export function validateDeliverableUpload(file: {
  name: string
  size: number
  type?: string
}): { valid: boolean; normalizedMime: string; error?: string } {
  if (!file || !file.name || file.size <= 0) {
    return { valid: false, normalizedMime: '', error: 'Deliverable file is empty or missing.' }
  }
  if (file.size > MAX_DELIVERABLE_BYTES) {
    return {
      valid: false,
      normalizedMime: '',
      error: 'Deliverable file exceeds the 100 MB maximum limit.',
    }
  }

  const lowerName = file.name.toLowerCase()
  const matchedExt = DELIVERABLE_EXTENSIONS.find((ext) => lowerName.endsWith(ext))
  const mime = (file.type || '').toLowerCase()

  if (!matchedExt && !ALLOWED_DELIVERABLE_MIME_TYPES.includes(mime as never)) {
    return {
      valid: false,
      normalizedMime: '',
      error: 'Unsupported deliverable format. Allowed formats: WAV, MP3, FLAC, AAC, or ZIP.',
    }
  }

  const fallbackMime =
    matchedExt === '.zip'
      ? 'application/zip'
      : matchedExt === '.mp3'
      ? 'audio/mpeg'
      : matchedExt === '.flac'
      ? 'audio/flac'
      : matchedExt === '.aac'
      ? 'audio/aac'
      : 'audio/wav'

  const normalizedMime = ALLOWED_DELIVERABLE_MIME_TYPES.includes(mime as never)
    ? mime
    : fallbackMime

  return { valid: true, normalizedMime }
}

export function validateAudioStorageUpload(file: {
  name: string
  size: number
  type?: string
}): { valid: boolean; normalizedMime: string; error?: string } {
  if (!file || !file.name || file.size <= 0) {
    return { valid: false, normalizedMime: '', error: 'Audio file is empty or missing.' }
  }
  if (file.size > MAX_AUDIO_ANALYSIS_BYTES) {
    return {
      valid: false,
      normalizedMime: '',
      error: 'Audio file exceeds the 50 MiB storage limit.',
    }
  }

  const lowerName = file.name.toLowerCase()
  const matchedExt = AUDIO_EXTENSIONS.find((ext) => lowerName.endsWith(ext))
  const mime = (file.type || '').toLowerCase()

  if (!matchedExt && !ALLOWED_AUDIO_STORAGE_MIME_TYPES.includes(mime as never)) {
    return {
      valid: false,
      normalizedMime: '',
      error: 'Unsupported audio file type. Allowed formats: WAV, MP3, FLAC, OGG, AAC, M4A, WEBM.',
    }
  }

  const fallbackMime =
    matchedExt === '.mp3'
      ? 'audio/mpeg'
      : matchedExt === '.flac'
      ? 'audio/flac'
      : matchedExt === '.ogg'
      ? 'audio/ogg'
      : matchedExt === '.aac'
      ? 'audio/aac'
      : matchedExt === '.m4a'
      ? 'audio/mp4'
      : matchedExt === '.webm'
      ? 'audio/webm'
      : 'audio/wav'

  const normalizedMime = ALLOWED_AUDIO_STORAGE_MIME_TYPES.includes(mime as never)
    ? mime
    : fallbackMime

  return { valid: true, normalizedMime }
}

export function isValidUuidString(value: string | null | undefined): value is string {
  return !!value && UUID_REGEX.test(value.trim())
}
