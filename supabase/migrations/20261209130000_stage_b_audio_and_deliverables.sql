-- Migration: 20261209130000_stage_b_audio_and_deliverables.sql
-- Description: Stage B persistent storage for audio_analyses (private bucket + storage_path)
--              and project_deliverables metadata table with composite tenant FKs, RLS, and
--              storage ownership policies.

BEGIN;

-- ============================================================================
-- 1. ADD STORAGE_PATH TO AUDIO_ANALYSES & UPDATE IMMUTABILITY GUARD
-- ============================================================================
ALTER TABLE public.audio_analyses
  ADD COLUMN IF NOT EXISTS storage_path text UNIQUE;

CREATE OR REPLACE FUNCTION public.prevent_immutable_audio_analysis_updates()
RETURNS trigger AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR
     NEW.studio_id IS DISTINCT FROM OLD.studio_id OR
     NEW.file_name IS DISTINCT FROM OLD.file_name OR
     NEW.file_size_bytes IS DISTINCT FROM OLD.file_size_bytes OR
     NEW.file_hash_sha256 IS DISTINCT FROM OLD.file_hash_sha256 OR
     NEW.mime_type IS DISTINCT FROM OLD.mime_type OR
     NEW.duration_seconds IS DISTINCT FROM OLD.duration_seconds OR
     NEW.sample_rate IS DISTINCT FROM OLD.sample_rate OR
     NEW.channel_count IS DISTINCT FROM OLD.channel_count OR
     NEW.sample_count_total IS DISTINCT FROM OLD.sample_count_total OR
     NEW.sample_peak_dbfs IS DISTINCT FROM OLD.sample_peak_dbfs OR
     NEW.true_peak_dbfs IS DISTINCT FROM OLD.true_peak_dbfs OR
     NEW.broadband_rms_dbfs IS DISTINCT FROM OLD.broadband_rms_dbfs OR
     NEW.crest_factor_db IS DISTINCT FROM OLD.crest_factor_db OR
     NEW.near_full_scale_count IS DISTINCT FROM OLD.near_full_scale_count OR
     NEW.near_full_scale_ratio IS DISTINCT FROM OLD.near_full_scale_ratio OR
     NEW.near_full_scale_detected IS DISTINCT FROM OLD.near_full_scale_detected OR
     NEW.clipping_event_count IS DISTINCT FROM OLD.clipping_event_count OR
     NEW.clipping_detected IS DISTINCT FROM OLD.clipping_detected OR
     NEW.diagnostics_payload IS DISTINCT FROM OLD.diagnostics_payload OR
     NEW.canonical_payload_sha256 IS DISTINCT FROM OLD.canonical_payload_sha256 OR
     (OLD.storage_path IS NOT NULL AND NEW.storage_path IS DISTINCT FROM OLD.storage_path) OR
     NEW.created_by IS DISTINCT FROM OLD.created_by OR
     NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'audio_analyses diagnostic fields are immutable' USING ERRCODE = 'P0001';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

REVOKE ALL ON FUNCTION public.prevent_immutable_audio_analysis_updates() FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 2. PRIVATE AUDIO-ANALYSES STORAGE BUCKET & RLS
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'audio-analyses',
  'audio-analyses',
  false,
  52428800, -- 50 MiB max per audio file
  ARRAY[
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
    'audio/webm'
  ]::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Staff can upload audio analyses files" ON storage.objects;
DROP POLICY IF EXISTS "Staff can update audio analyses files" ON storage.objects;
DROP POLICY IF EXISTS "Staff can delete audio analyses files" ON storage.objects;
DROP POLICY IF EXISTS "Authorized users can read audio analyses files" ON storage.objects;

CREATE POLICY "Staff can upload audio analyses files" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'audio-analyses'
    AND array_length(storage.foldername(name), 1) >= 1
    AND public.has_role_on_studio(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
    )
  );

CREATE POLICY "Staff can update audio analyses files" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'audio-analyses'
    AND array_length(storage.foldername(name), 1) >= 1
    AND public.has_role_on_studio(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
    )
  )
  WITH CHECK (
    bucket_id = 'audio-analyses'
    AND array_length(storage.foldername(name), 1) >= 1
    AND public.has_role_on_studio(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
    )
  );

CREATE POLICY "Staff can delete audio analyses files" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'audio-analyses'
    AND array_length(storage.foldername(name), 1) >= 1
    AND public.has_role_on_studio(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
    )
  );

CREATE POLICY "Authorized users can read audio analyses files" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'audio-analyses'
    AND array_length(storage.foldername(name), 1) >= 1
    AND (
      public.has_role_on_studio(
        ((storage.foldername(name))[1])::uuid,
        ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
      )
      OR EXISTS (
        SELECT 1
        FROM public.audio_analyses aa
        JOIN public.projects p ON p.studio_id = aa.studio_id AND p.id = aa.project_id
        JOIN public.artists a ON a.studio_id = p.studio_id AND a.id = p.artist_id
        WHERE aa.storage_path = storage.objects.name
          AND aa.project_id IS NOT NULL
          AND a.profile_id = auth.uid()
      )
    )
  );

-- ============================================================================
-- 3. PROJECT_DELIVERABLES METADATA TABLE & RLS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.project_deliverables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id uuid NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
  project_id uuid NOT NULL,
  file_name text NOT NULL CHECK (char_length(trim(file_name)) > 0),
  deliverable_type text NOT NULL DEFAULT 'Master WAV',
  mime_type text NOT NULL,
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 104857600),
  storage_path text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'Ready' CHECK (status IN ('Ready', 'In Review', 'Approved')),
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT fk_project_deliverables_project
    FOREIGN KEY (studio_id, project_id)
    REFERENCES public.projects(studio_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_project_deliverables_studio_project_created
  ON public.project_deliverables (studio_id, project_id, created_at DESC);

ALTER TABLE public.project_deliverables ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authorized users can view project deliverables" ON public.project_deliverables;
DROP POLICY IF EXISTS "Staff can insert project deliverables" ON public.project_deliverables;
DROP POLICY IF EXISTS "Staff can update project deliverables" ON public.project_deliverables;
DROP POLICY IF EXISTS "Staff can delete project deliverables" ON public.project_deliverables;

CREATE POLICY "Authorized users can view project deliverables"
  ON public.project_deliverables FOR SELECT TO authenticated
  USING (
    public.has_role_on_studio(
      studio_id,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
    )
    OR EXISTS (
      SELECT 1
      FROM public.projects p
      JOIN public.artists a ON a.studio_id = p.studio_id AND a.id = p.artist_id
      WHERE p.studio_id = project_deliverables.studio_id
        AND p.id = project_deliverables.project_id
        AND a.profile_id = auth.uid()
    )
  );

CREATE POLICY "Staff can insert project deliverables"
  ON public.project_deliverables FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND public.has_role_on_studio(
      studio_id,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
    )
  );

CREATE POLICY "Staff can update project deliverables"
  ON public.project_deliverables FOR UPDATE TO authenticated
  USING (
    public.has_role_on_studio(
      studio_id,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
    )
  )
  WITH CHECK (
    public.has_role_on_studio(
      studio_id,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
    )
  );

CREATE POLICY "Staff can delete project deliverables"
  ON public.project_deliverables FOR DELETE TO authenticated
  USING (
    public.has_role_on_studio(
      studio_id,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
    )
  );

REVOKE ALL ON TABLE public.project_deliverables FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.project_deliverables TO authenticated;

-- ============================================================================
-- 4. FIX QUALIFIED STORAGE.OBJECTS.NAME IN PROJECT-DELIVERABLES READ RLS
-- ============================================================================
-- Migration 20261120160000 referenced unqualified `name` inside a JOIN with
-- `public.artists a`, causing PostgreSQL to bind `name` to `a.name` instead
-- of `storage.objects.name`. Qualify `storage.objects.name` explicitly.
DROP POLICY IF EXISTS "Authorized users can read project deliverables" ON storage.objects;
CREATE POLICY "Authorized users can read project deliverables" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'project-deliverables'
    AND array_length(storage.foldername(storage.objects.name), 1) >= 2
    AND (
      public.has_role_on_studio(
        ((storage.foldername(storage.objects.name))[1])::uuid,
        ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
      )
      OR EXISTS (
        SELECT 1
        FROM public.projects p
        JOIN public.artists a ON a.studio_id = p.studio_id AND a.id = p.artist_id
        WHERE p.id = ((storage.foldername(storage.objects.name))[2])::uuid
          AND p.studio_id = ((storage.foldername(storage.objects.name))[1])::uuid
          AND a.profile_id = auth.uid()
      )
    )
  );

COMMIT;
