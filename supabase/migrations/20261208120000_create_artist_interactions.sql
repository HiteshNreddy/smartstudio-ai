-- Migration: 20261208120000_create_artist_interactions.sql
-- Description: Tenant-scoped artist CRM interaction timeline (calls, meetings, WhatsApp,
--              emails, general notes, and follow-up dates) with composite FK tenant
--              integrity, immutability guard, and staff-only RLS policies.

BEGIN;

-- 1. Artist Interactions Table
CREATE TABLE IF NOT EXISTS public.artist_interactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id uuid NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
  artist_id uuid NOT NULL,
  interaction_type text NOT NULL CHECK (interaction_type IN ('call', 'meeting', 'whatsapp', 'email', 'note')),
  notes text NOT NULL CHECK (char_length(trim(notes)) > 0),
  follow_up_date date,
  -- Historical creator identifier (intentionally omits FK ON DELETE SET NULL so
  -- deleting an auth user never conflicts with created_by immutability).
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT fk_artist_interactions_artist
    FOREIGN KEY (studio_id, artist_id)
    REFERENCES public.artists(studio_id, id)
    ON DELETE CASCADE
);

-- 2. Performance Indexes
CREATE INDEX IF NOT EXISTS idx_artist_interactions_studio_artist_created
  ON public.artist_interactions (studio_id, artist_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_artist_interactions_studio_followup
  ON public.artist_interactions (studio_id, follow_up_date)
  WHERE follow_up_date IS NOT NULL;

-- 3. Immutability Guard & Timestamp Trigger
CREATE OR REPLACE FUNCTION public.prevent_immutable_artist_interaction_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR
     NEW.studio_id IS DISTINCT FROM OLD.studio_id OR
     NEW.artist_id IS DISTINCT FROM OLD.artist_id OR
     NEW.created_by IS DISTINCT FROM OLD.created_by OR
     NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'artist_interactions identity and ownership fields are immutable' USING ERRCODE = 'P0001';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_immutable_artist_interaction_updates() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tr_prevent_immutable_artist_interaction_updates ON public.artist_interactions;
CREATE TRIGGER tr_prevent_immutable_artist_interaction_updates
  BEFORE UPDATE ON public.artist_interactions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_artist_interaction_updates();

-- 4. Row-Level Security (Strictly Staff Only — Never Exposed to External Customers)
ALTER TABLE public.artist_interactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can view artist interactions" ON public.artist_interactions;
CREATE POLICY "Staff can view artist interactions"
  ON public.artist_interactions FOR SELECT TO authenticated
  USING (
    public.has_role_on_studio(
      studio_id,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
    )
  );

DROP POLICY IF EXISTS "Staff can insert artist interactions" ON public.artist_interactions;
CREATE POLICY "Staff can insert artist interactions"
  ON public.artist_interactions FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.has_role_on_studio(
      studio_id,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role, 'engineer'::public.user_role]
    )
  );

DROP POLICY IF EXISTS "Staff can update artist interactions" ON public.artist_interactions;
CREATE POLICY "Staff can update artist interactions"
  ON public.artist_interactions FOR UPDATE TO authenticated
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

DROP POLICY IF EXISTS "Staff can delete artist interactions" ON public.artist_interactions;
CREATE POLICY "Staff can delete artist interactions"
  ON public.artist_interactions FOR DELETE TO authenticated
  USING (
    public.has_role_on_studio(
      studio_id,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role]
    )
    OR (
      created_by = auth.uid()
      AND public.has_role_on_studio(
        studio_id,
        ARRAY['engineer'::public.user_role]
      )
    )
  );

-- 5. Least-Privilege Grants
REVOKE ALL ON TABLE public.artist_interactions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.artist_interactions TO authenticated;
GRANT ALL ON TABLE public.artist_interactions TO service_role;

COMMIT;
