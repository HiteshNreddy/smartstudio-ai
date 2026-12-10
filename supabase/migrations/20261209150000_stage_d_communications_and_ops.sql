-- Stage D: AI Communication Integrations & Studio Operations
-- Additive migration:
-- 1. Extend artist_interactions for human-approved email & WhatsApp delivery tracking + idempotency
-- 2. Add owner-only UPDATE RLS policy on studios for organization, timezone, and operating hours
-- 3. Add SECURITY DEFINER update_staff_member_role RPC preventing last-owner demotion & logging audit_logs
-- 4. Add audit_logs studio+created_at index for fast owner audit viewer

BEGIN;

-- 1. Extend public.artist_interactions
ALTER TABLE public.artist_interactions
  ADD COLUMN IF NOT EXISTS subject text,
  ADD COLUMN IF NOT EXISTS recipient text,
  ADD COLUMN IF NOT EXISTS delivery_status text,
  ADD COLUMN IF NOT EXISTS provider text,
  ADD COLUMN IF NOT EXISTS provider_message_id text,
  ADD COLUMN IF NOT EXISTS delivery_error text,
  ADD COLUMN IF NOT EXISTS sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS idempotency_key text;

ALTER TABLE public.artist_interactions
  DROP CONSTRAINT IF EXISTS ck_artist_interactions_delivery_status;

ALTER TABLE public.artist_interactions
  ADD CONSTRAINT ck_artist_interactions_delivery_status
  CHECK (
    delivery_status IS NULL
    OR delivery_status IN ('queued', 'sent', 'failed', 'opened_fallback')
  );

ALTER TABLE public.artist_interactions
  DROP CONSTRAINT IF EXISTS ck_artist_interactions_provider;

ALTER TABLE public.artist_interactions
  ADD CONSTRAINT ck_artist_interactions_provider
  CHECK (
    provider IS NULL
    OR provider IN ('resend', 'whatsapp_cloud', 'whatsapp_web')
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_artist_interactions_idempotency_key
  ON public.artist_interactions (studio_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_artist_interactions_delivery_status
  ON public.artist_interactions (studio_id, artist_id, delivery_status)
  WHERE delivery_status IS NOT NULL;

-- 2. Owner-only UPDATE policy on public.studios
DROP POLICY IF EXISTS "Owners can update studio settings" ON public.studios;
CREATE POLICY "Owners can update studio settings"
  ON public.studios
  FOR UPDATE
  TO authenticated
  USING (public.has_role_on_studio(id, ARRAY['owner'::public.user_role]))
  WITH CHECK (public.has_role_on_studio(id, ARRAY['owner'::public.user_role]));

-- 3. Fast index for owner audit log viewer
CREATE INDEX IF NOT EXISTS idx_audit_logs_studio_created
  ON public.audit_logs (studio_id, created_at DESC);

-- 4. Safe staff role management RPC (Owner-only, prevents last-owner demotion, audits changes)
CREATE OR REPLACE FUNCTION public.update_staff_member_role(
  p_studio_id uuid,
  p_membership_id uuid,
  p_new_role public.user_role
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_target record;
  v_owner_count integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_role_on_studio(p_studio_id, ARRAY['owner'::public.user_role]) THEN
    RAISE EXCEPTION 'Forbidden: Only studio owners can change staff roles';
  END IF;

  IF p_new_role NOT IN ('owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role) THEN
    RAISE EXCEPTION 'Invalid staff role: %', p_new_role;
  END IF;

  SELECT id, user_id, role
  INTO v_target
  FROM public.studio_memberships
  WHERE id = p_membership_id
    AND studio_id = p_studio_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staff membership not found';
  END IF;

  IF v_target.role = 'artist'::public.user_role THEN
    RAISE EXCEPTION 'Cannot change external customer role through staff role management';
  END IF;

  IF v_target.role = 'owner'::public.user_role AND p_new_role <> 'owner'::public.user_role THEN
    SELECT count(*) INTO v_owner_count
    FROM public.studio_memberships
    WHERE studio_id = p_studio_id
      AND role = 'owner'::public.user_role;

    IF v_owner_count <= 1 THEN
      RAISE EXCEPTION 'Cannot demote the sole remaining studio owner';
    END IF;
  END IF;

  UPDATE public.studio_memberships
  SET role = p_new_role
  WHERE id = p_membership_id
    AND studio_id = p_studio_id;

  INSERT INTO public.audit_logs (studio_id, user_id, action, entity_type, entity_id, details)
  VALUES (
    p_studio_id,
    v_actor,
    'staff_role_updated',
    'studio_membership',
    p_membership_id,
    jsonb_build_object(
      'target_user_id', v_target.user_id,
      'previous_role', v_target.role,
      'new_role', p_new_role
    )
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.update_staff_member_role(uuid, uuid, public.user_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_staff_member_role(uuid, uuid, public.user_role) TO authenticated;

COMMIT;
