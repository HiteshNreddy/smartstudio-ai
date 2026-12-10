import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  buildAudioAnalysisStoragePath,
  buildDeliverableStoragePath,
  MAX_AUDIO_ANALYSIS_BYTES,
  MAX_DELIVERABLE_BYTES,
  sanitizeStorageFileName,
  validateAudioStorageUpload,
  validateDeliverableUpload,
} from '../src/lib/storage/validation.ts'

describe('Stage B — Storage Path & File Validation Guards', () => {
  test('sanitizeStorageFileName strips unsafe path traversal characters', () => {
    assert.equal(sanitizeStorageFileName('../../../etc/passwd'), '.._.._.._etc_passwd')
    assert.equal(sanitizeStorageFileName('  Master Vocal (Final).wav  '), 'Master_Vocal__Final_.wav')
  })

  test('buildDeliverableStoragePath and buildAudioAnalysisStoragePath scope cleanly by studioId', () => {
    const p1 = buildDeliverableStoragePath('studio-1', 'proj-1', 'stem mix.wav', 'del-1')
    assert.equal(p1, 'studio-1/proj-1/del-1-stem_mix.wav')

    const p2 = buildAudioAnalysisStoragePath('studio-1', 'ana-1', 'mix bus.flac')
    assert.equal(p2, 'studio-1/ana-1-mix_bus.flac')
  })

  test('validateDeliverableUpload enforces 100 MB cap and allowed MIME/extensions', () => {
    const okWav = validateDeliverableUpload({
      name: 'Master.wav',
      size: 1024 * 1024,
      type: 'audio/wav',
    })
    assert.equal(okWav.valid, true)
    assert.equal(okWav.normalizedMime, 'audio/wav')

    const okZip = validateDeliverableUpload({
      name: 'Stems.zip',
      size: 5000,
      type: '',
    })
    assert.equal(okZip.valid, true)
    assert.equal(okZip.normalizedMime, 'application/zip')

    const tooBig = validateDeliverableUpload({
      name: 'Huge.wav',
      size: MAX_DELIVERABLE_BYTES + 1,
      type: 'audio/wav',
    })
    assert.equal(tooBig.valid, false)

    const badExt = validateDeliverableUpload({
      name: 'malware.exe',
      size: 1024,
      type: 'application/x-msdownload',
    })
    assert.equal(badExt.valid, false)
  })

  test('validateAudioStorageUpload enforces 50 MiB cap and audio-only formats', () => {
    const okFlac = validateAudioStorageUpload({
      name: 'Mixdown.flac',
      size: 10 * 1024 * 1024,
      type: 'audio/flac',
    })
    assert.equal(okFlac.valid, true)

    const tooBig = validateAudioStorageUpload({
      name: 'Large.wav',
      size: MAX_AUDIO_ANALYSIS_BYTES + 1,
      type: 'audio/wav',
    })
    assert.equal(tooBig.valid, false)

    const rejectZip = validateAudioStorageUpload({
      name: 'Archive.zip',
      size: 2048,
      type: 'application/zip',
    })
    assert.equal(rejectZip.valid, false)
  })
})

describe('Stage B — Persistent UI & Migration Contracts', () => {
  test('fake deliverable placeholders and dummy Blob generators are completely removed', () => {
    const projectClient = fs.readFileSync(
      path.resolve('src/app/projects/project-client-view.tsx'),
      'utf8'
    )
    const customerClient = fs.readFileSync(
      path.resolve('src/app/customer/customer-client-view.tsx'),
      'utf8'
    )

    assert.doesNotMatch(projectClient, /SmartStudio AI Master Audio Sample/)
    assert.doesNotMatch(projectClient, /Full Stem Session\.zip/)
    assert.doesNotMatch(projectClient, /Add File Entry/)
    assert.doesNotMatch(customerClient, /SmartStudio AI Studio Deliverable Track/)
    assert.match(projectClient, /getDeliverableSignedUrlAction/)
    assert.match(customerClient, /getDeliverableSignedUrlAction/)
    assert.match(customerClient, /getAudioAnalysisSignedUrlAction/)
  })

  test('Stage B SQL migration defines project_deliverables, private audio-analyses bucket, and immutability', () => {
    const sql = fs.readFileSync(
      path.resolve('supabase/migrations/20261209130000_stage_b_audio_and_deliverables.sql'),
      'utf8'
    )

    assert.match(sql, /ADD COLUMN IF NOT EXISTS storage_path text UNIQUE/)
    assert.match(sql, /'audio-analyses'/)
    assert.match(sql, /52428800/)
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.project_deliverables/)
    assert.match(sql, /fk_project_deliverables_project/)
    assert.match(sql, /ENABLE ROW LEVEL SECURITY/)
    assert.match(sql, /REVOKE ALL ON TABLE public\.project_deliverables FROM PUBLIC, anon/)
  })

  test('upload and analysis actions clean up orphaned storage objects on DB insert failure', () => {
    const projActions = fs.readFileSync(path.resolve('src/app/projects/actions.ts'), 'utf8')
    const audioActions = fs.readFileSync(path.resolve('src/app/audio-analysis/actions.ts'), 'utf8')

    assert.match(projActions, /\.from\('project-deliverables'\)\.remove\(\[filePath\]\)/)
    assert.match(audioActions, /\.from\('audio-analyses'\)\.remove\(\[storagePath\]\)/)
  })
})
