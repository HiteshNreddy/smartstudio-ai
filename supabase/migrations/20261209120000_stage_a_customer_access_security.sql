-- Migration: 20261209120000_stage_a_customer_access_security.sql
-- Description: Stage A security hardening for public customer access registration
--              under strict RLS and atomic conflict-safe approval RPCs.

BEGIN;

-- ============================================================================
-- 1. PUBLIC CUSTOMER ACCESS REGISTRATION RPC
-- ============================================================================
-- Solves the RLS deadlock where a newly signed-up customer has no row in
-- studio_memberships, artists, or studio_access_requests and therefore cannot
-- query public.studios to resolve studio_id client-side.
CREATE OR REPLACE FUNCTION public.register_customer_access_request(
  p_requested_artist_name text,
  p_genre text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_notes text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_studio_id uuid;
  v_req_id uuid;
  v_existing_status text;
  v_artist_name text;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to register a studio access request';
  END IF;

  -- Prevent internal staff members from turning into customer portal applicants
  IF EXISTS (
    SELECT 1
    FROM public.studio_memberships
    WHERE user_id = v_user_id
      AND role IN ('owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role)
  ) THEN
    RAISE EXCEPTION 'Forbidden: Studio staff accounts cannot submit customer access requests';
  END IF;

  SELECT id INTO v_studio_id
  FROM public.studios
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_studio_id IS NULL THEN
    RAISE EXCEPTION 'No studio workspace has been initialized yet';
  END IF;

  v_artist_name := COALESCE(NULLIF(trim(p_requested_artist_name), ''), 'Self-Registered Artist');

  -- Preserve already resolved (approved, rejected, revoked) decisions against client overwrite
  SELECT id, status INTO v_req_id, v_existing_status
  FROM public.studio_access_requests
  WHERE studio_id = v_studio_id
    AND user_id = v_user_id;

  IF v_req_id IS NOT NULL THEN
    IF v_existing_status = 'pending' THEN
      UPDATE public.studio_access_requests
      SET requested_artist_name = v_artist_name,
          genre = COALESCE(NULLIF(trim(p_genre), ''), genre),
          phone = COALESCE(NULLIF(trim(p_phone), ''), phone),
          notes = COALESCE(NULLIF(trim(p_notes), ''), notes),
          updated_at = now()
      WHERE id = v_req_id;
    END IF;
    RETURN v_req_id;
  END IF;

  INSERT INTO public.studio_access_requests (
    studio_id,
    user_id,
    requested_artist_name,
    genre,
    phone,
    notes,
    status
  ) VALUES (
    v_studio_id,
    v_user_id,
    v_artist_name,
    NULLIF(trim(p_genre), ''),
    NULLIF(trim(p_phone), ''),
    NULLIF(trim(p_notes), ''),
    'pending'
  )
  RETURNING id INTO v_req_id;

  RETURN v_req_id;
END;
$$;

-- ============================================================================
-- 2. HARDEN ATOMIC APPROVAL RPC (OPTIONAL TARGET ARTIST CREATION + LINK GUARD)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.approve_studio_access_request(
  p_request_id uuid,
  p_target_artist_id uuid DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_reviewer_id uuid;
  v_request RECORD;
  v_target_artist RECORD;
  v_final_artist_id uuid;
  v_lock_key bigint;
BEGIN
  v_reviewer_id := auth.uid();
  IF v_reviewer_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_request
  FROM public.studio_access_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Access request not found';
  END IF;

  IF NOT public.has_role_on_studio(v_request.studio_id, ARRAY['owner'::public.user_role, 'admin'::public.user_role]) THEN
    RAISE EXCEPTION 'Forbidden: Only owners and admins can approve studio access requests';
  END IF;

  IF v_request.status != 'pending' THEN
    RAISE EXCEPTION 'Access request has already been resolved with status %', v_request.status;
  END IF;

  v_lock_key := (
    'x' || substr(
      md5('artist:' || v_request.studio_id::text || ':' || COALESCE(p_target_artist_id, p_request_id)::text),
      1,
      16
    )
  )::bit(64)::bigint;
  PERFORM pg_advisory_xact_lock(v_lock_key);

  IF p_target_artist_id IS NOT NULL THEN
    SELECT id, profile_id INTO v_target_artist
    FROM public.artists
    WHERE id = p_target_artist_id
      AND studio_id = v_request.studio_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target artist not found in this studio';
    END IF;

    IF v_target_artist.profile_id IS NOT NULL AND v_target_artist.profile_id != v_request.user_id THEN
      RAISE EXCEPTION 'Artist record is already linked to another client account';
    END IF;

    UPDATE public.artists
    SET profile_id = v_request.user_id,
        status = 'active',
        updated_at = now()
    WHERE id = p_target_artist_id
      AND studio_id = v_request.studio_id;

    v_final_artist_id := p_target_artist_id;
  ELSE
    INSERT INTO public.artists (
      studio_id,
      profile_id,
      name,
      genre,
      phone,
      status
    ) VALUES (
      v_request.studio_id,
      v_request.user_id,
      v_request.requested_artist_name,
      v_request.genre,
      v_request.phone,
      'active'
    )
    RETURNING id INTO v_final_artist_id;
  END IF;

  UPDATE public.studio_access_requests
  SET status = 'approved',
      artist_id = v_final_artist_id,
      reviewed_by = v_reviewer_id,
      reviewed_at = now(),
      updated_at = now()
  WHERE id = p_request_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.register_customer_access_request(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_customer_access_request(text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.approve_studio_access_request(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_studio_access_request(uuid, uuid) TO authenticated;

-- ============================================================================
-- 3. ALIGN AUDIO_ANALYSES SELECT RLS WITH PORTAL PROFILE LINKING
-- ============================================================================
-- Migration 20261120160000 removed studio_memberships for portal customers, linking
-- them via public.artists.profile_id instead. Update audio_analyses SELECT RLS
-- so approved customers can read analyses belonging strictly to their projects,
-- while revoked/unlinked customers immediately lose access.
DROP POLICY IF EXISTS "Users can view studio analyses with role scoping" ON public.audio_analyses;
CREATE POLICY "Users can view studio analyses with role scoping"
ON public.audio_analyses FOR SELECT TO authenticated
USING (
  public.has_role_on_studio(
    studio_id,
    ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
  )
  OR (
    project_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.projects p
      JOIN public.artists a ON a.studio_id = p.studio_id AND a.id = p.artist_id
      WHERE p.studio_id = audio_analyses.studio_id
        AND p.id = audio_analyses.project_id
        AND a.profile_id = auth.uid()
    )
  )
);

COMMIT;
