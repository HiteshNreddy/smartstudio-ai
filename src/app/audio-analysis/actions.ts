'use server';

import { revalidatePath } from 'next/cache';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  assertStudioRole,
  getActiveStudio,
  isSupabaseConfigured,
  requireAuthenticatedUser,
} from '@/lib/supabase/auth';
import type { Database } from '@/lib/supabase/database.types';
import type { MultiChannelAudioAnalysis } from '@/lib/audio/analysis';
import {
  computeCanonicalRatio,
  canonicalizeJson,
  computeCanonicalPayloadSha256,
} from '@/lib/audio/canonical';
import {
  buildAudioAnalysisStoragePath,
  isValidUuidString,
  validateAudioStorageUpload,
} from '@/lib/storage/validation';

export {
  computeCanonicalRatio,
  canonicalizeJson,
  computeCanonicalPayloadSha256,
};

export type AudioAnalysisRow = Database['public']['Tables']['audio_analyses']['Row'];

export interface SaveAudioAnalysisInput {
  studioId: string;
  projectId?: string | null;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  durationSeconds: number;
  sampleRate: number;
  channelCount: number;
  diagnosticsPayload: MultiChannelAudioAnalysis;
  notes?: string | null;
  storagePath?: string | null;
}

const STAFF_ROLES = ['owner' as const, 'admin' as const, 'engineer' as const];

export async function saveAudioAnalysisAction(
  input: SaveAudioAnalysisInput
): Promise<{ success: boolean; data?: AudioAnalysisRow; error?: string }> {
  try {
    if (!isSupabaseConfigured()) {
      return { success: false, error: 'Database is not configured.' };
    }

    const user = await requireAuthenticatedUser();
    const activeStudio = await getActiveStudio();
    if (!activeStudio) {
      return { success: false, error: 'No active studio found.' };
    }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES);
    const studioId = activeStudio.studio.id;

    if (input.studioId && input.studioId !== studioId) {
      return { success: false, error: 'Forbidden: Studio mismatch.' };
    }

    const supabase = await createServerSupabaseClient();
    const projectId = input.projectId && isValidUuidString(input.projectId) ? input.projectId : null;
    const sampleCountTotal = Math.round(input.durationSeconds * input.sampleRate) * input.channelCount;
    const combined = input.diagnosticsPayload.combinedMetrics;

    const nearFullScaleCount = combined.nearFullScaleSampleCount;
    const nearFullScaleRatioStr = computeCanonicalRatio(nearFullScaleCount, sampleCountTotal);
    const nearFullScaleRatio = parseFloat(nearFullScaleRatioStr);

    const canonicalSha256 = computeCanonicalPayloadSha256(input.diagnosticsPayload, studioId, projectId);

    const { data, error } = await supabase
      .from('audio_analyses')
      .insert({
        studio_id: studioId,
        project_id: projectId,
        file_name: input.fileName,
        file_size_bytes: input.fileSizeBytes,
        mime_type: input.mimeType,
        duration_seconds: input.durationSeconds,
        sample_rate: input.sampleRate,
        channel_count: input.channelCount,
        sample_count_total: sampleCountTotal,
        sample_peak_dbfs: combined.samplePeakDbfs,
        true_peak_dbfs: combined.samplePeakDbfs,
        broadband_rms_dbfs: combined.broadbandRmsDbfs,
        crest_factor_db: combined.crestFactorDb,
        near_full_scale_count: nearFullScaleCount,
        near_full_scale_ratio: nearFullScaleRatio,
        near_full_scale_detected: combined.isNearFullScaleDetected,
        clipping_event_count: combined.nearFullScaleSampleCount,
        clipping_detected: combined.isNearFullScaleDetected,
        diagnostics_payload: input.diagnosticsPayload as unknown as Database['public']['Tables']['audio_analyses']['Insert']['diagnostics_payload'],
        canonical_payload_sha256: canonicalSha256,
        storage_path: input.storagePath ?? null,
        notes: input.notes || null,
        created_by: user.id,
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return { success: false, error: 'This audio analysis report has already been saved for this studio and project.' };
      }
      return { success: false, error: error.message };
    }

    revalidatePath('/audio-analysis');
    revalidatePath('/customer');
    return { success: true, data };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to save audio analysis report.';
    return { success: false, error: message };
  }
}

export async function saveAudioAnalysisWithAudioAction(
  formData: FormData
): Promise<{ success: boolean; data?: AudioAnalysisRow; error?: string }> {
  try {
    if (!isSupabaseConfigured()) {
      return { success: false, error: 'Database is not configured.' };
    }

    const user = await requireAuthenticatedUser();
    const activeStudio = await getActiveStudio();
    if (!activeStudio) {
      return { success: false, error: 'No active studio found.' };
    }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES);
    const studioId = activeStudio.studio.id;

    const file = formData.get('file') as File | null;
    const rawPayload = formData.get('diagnosticsPayload') as string | null;
    const rawProjectId = (formData.get('projectId') as string | null)?.trim() || null;
    const notes = (formData.get('notes') as string | null)?.trim() || null;

    if (!file || !(file instanceof File)) {
      return { success: false, error: 'Audio file is required to save persistent analysis.' };
    }
    if (!rawPayload) {
      return { success: false, error: 'DSP diagnostics payload is required.' };
    }

    const validation = validateAudioStorageUpload({
      name: file.name,
      size: file.size,
      type: file.type,
    });
    if (!validation.valid) {
      return { success: false, error: validation.error || 'Invalid audio file.' };
    }

    let diagnosticsPayload: MultiChannelAudioAnalysis;
    try {
      diagnosticsPayload = JSON.parse(rawPayload) as MultiChannelAudioAnalysis;
    } catch {
      return { success: false, error: 'Malformed diagnostics JSON payload.' };
    }

    const supabase = await createServerSupabaseClient();

    let projectId: string | null = null;
    if (rawProjectId) {
      if (!isValidUuidString(rawProjectId)) {
        return { success: false, error: 'Invalid project identifier.' };
      }
      const { data: proj, error: projErr } = await supabase
        .from('projects')
        .select('id')
        .eq('id', rawProjectId)
        .eq('studio_id', studioId)
        .maybeSingle();

      if (projErr || !proj) {
        return { success: false, error: 'Selected project does not belong to your active studio.' };
      }
      projectId = proj.id;
    }

    const analysisId = crypto.randomUUID();
    const storagePath = buildAudioAnalysisStoragePath(studioId, analysisId, file.name);

    const { error: uploadErr } = await supabase.storage
      .from('audio-analyses')
      .upload(storagePath, file, {
        contentType: validation.normalizedMime,
        upsert: false,
      });

    if (uploadErr) {
      return { success: false, error: `Audio storage upload failed: ${uploadErr.message}` };
    }

    const sampleCountTotal =
      Math.round(diagnosticsPayload.durationSeconds * diagnosticsPayload.sampleRate) *
      diagnosticsPayload.numberOfChannels;
    const combined = diagnosticsPayload.combinedMetrics;
    const nearFullScaleCount = combined.nearFullScaleSampleCount;
    const nearFullScaleRatioStr = computeCanonicalRatio(nearFullScaleCount, sampleCountTotal);
    const nearFullScaleRatio = parseFloat(nearFullScaleRatioStr);
    const canonicalSha256 = computeCanonicalPayloadSha256(diagnosticsPayload, studioId, projectId);

    const { data, error } = await supabase
      .from('audio_analyses')
      .insert({
        id: analysisId,
        studio_id: studioId,
        project_id: projectId,
        file_name: file.name,
        file_size_bytes: file.size,
        mime_type: validation.normalizedMime,
        duration_seconds: diagnosticsPayload.durationSeconds,
        sample_rate: diagnosticsPayload.sampleRate,
        channel_count: diagnosticsPayload.numberOfChannels,
        sample_count_total: sampleCountTotal,
        sample_peak_dbfs: combined.samplePeakDbfs,
        true_peak_dbfs: combined.samplePeakDbfs,
        broadband_rms_dbfs: combined.broadbandRmsDbfs,
        crest_factor_db: combined.crestFactorDb,
        near_full_scale_count: nearFullScaleCount,
        near_full_scale_ratio: nearFullScaleRatio,
        near_full_scale_detected: combined.isNearFullScaleDetected,
        clipping_event_count: nearFullScaleCount,
        clipping_detected: combined.isNearFullScaleDetected,
        diagnostics_payload: diagnosticsPayload as unknown as Database['public']['Tables']['audio_analyses']['Insert']['diagnostics_payload'],
        canonical_payload_sha256: canonicalSha256,
        storage_path: storagePath,
        notes,
        created_by: user.id,
      })
      .select()
      .single();

    if (error || !data) {
      // Clean up orphaned Storage audio object immediately on DB failure
      await supabase.storage.from('audio-analyses').remove([storagePath]).catch(() => {});
      if (error?.code === '23505') {
        return {
          success: false,
          error: 'This audio analysis report has already been saved for this studio and project.',
        };
      }
      return { success: false, error: error?.message || 'Failed to save audio analysis report.' };
    }

    revalidatePath('/audio-analysis');
    revalidatePath('/customer');
    return { success: true, data };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save audio analysis.',
    };
  }
}

export async function deleteAudioAnalysisAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!isSupabaseConfigured()) {
      return { success: false, error: 'Database is not configured.' };
    }

    await requireAuthenticatedUser();
    const activeStudio = await getActiveStudio();
    if (!activeStudio) {
      return { success: false, error: 'No active studio found.' };
    }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES);

    if (!isValidUuidString(id)) {
      return { success: false, error: 'Invalid audio analysis identifier.' };
    }

    const supabase = await createServerSupabaseClient();
    const { data: existing, error: fetchErr } = await supabase
      .from('audio_analyses')
      .select('id, storage_path')
      .eq('id', id)
      .eq('studio_id', activeStudio.studio.id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return { success: false, error: 'Audio analysis report not found.' };
    }

    const { error } = await supabase
      .from('audio_analyses')
      .delete()
      .eq('id', id)
      .eq('studio_id', activeStudio.studio.id);

    if (error) {
      return { success: false, error: error.message };
    }

    if (existing.storage_path) {
      await supabase.storage
        .from('audio-analyses')
        .remove([existing.storage_path])
        .catch(() => {});
    }

    revalidatePath('/audio-analysis');
    revalidatePath('/customer');
    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to delete audio analysis report.';
    return { success: false, error: message };
  }
}

export async function listStudioAudioAnalysesAction(
  studioId?: string
): Promise<{ success: boolean; data?: AudioAnalysisRow[]; error?: string }> {
  try {
    if (!isSupabaseConfigured()) {
      return { success: false, error: 'Database is not configured.' };
    }

    await requireAuthenticatedUser();
    const activeStudio = await getActiveStudio();
    if (!activeStudio) {
      return { success: false, error: 'No active studio found.' };
    }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES);

    if (studioId && studioId !== activeStudio.studio.id) {
      return { success: false, error: 'Forbidden: Cannot list audio analyses for another studio.' };
    }

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from('audio_analyses')
      .select('*')
      .eq('studio_id', activeStudio.studio.id)
      .order('created_at', { ascending: false });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data: data || [] };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to list audio analyses.';
    return { success: false, error: message };
  }
}

export async function getAudioAnalysisSignedUrlAction(
  analysisId: string
): Promise<{ error?: string; signedUrl?: string }> {
  try {
    if (!isSupabaseConfigured()) {
      return { error: 'Database is not configured.' };
    }

    await requireAuthenticatedUser();

    if (!isValidUuidString(analysisId)) {
      return { error: 'Invalid audio analysis identifier.' };
    }

    const supabase = await createServerSupabaseClient();
    // RLS on audio_analyses permits only studio staff OR the linked project artist.
    const { data: row, error: fetchErr } = await supabase
      .from('audio_analyses')
      .select('id, storage_path')
      .eq('id', analysisId)
      .maybeSingle();

    if (fetchErr || !row) {
      return { error: 'Unauthorized or audio analysis not found.' };
    }

    if (!row.storage_path) {
      return { error: 'No persisted audio file attached to this analysis report.' };
    }

    const { data, error } = await supabase.storage
      .from('audio-analyses')
      .createSignedUrl(row.storage_path, 120);

    if (error || !data?.signedUrl) {
      return { error: error?.message || 'Failed to generate audio signed URL.' };
    }

    return { signedUrl: data.signedUrl };
  } catch (err: unknown) {
    return {
      error: err instanceof Error ? err.message : 'Failed to generate audio download URL.',
    };
  }
}
