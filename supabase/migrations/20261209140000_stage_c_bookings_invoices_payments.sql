-- Migration: 20261209140000_stage_c_bookings_invoices_payments.sql
-- Description: Stage C studio operating hours/timezone, partially_paid invoice support,
--              append-only payments ledger with atomic recording RPC, and customer
--              eligible booking cancellation RPC.

BEGIN;

-- ============================================================================
-- 1. STUDIO OPERATING HOURS & TIMEZONE
-- ============================================================================
ALTER TABLE public.studios
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  ADD COLUMN IF NOT EXISTS opening_hour smallint NOT NULL DEFAULT 8,
  ADD COLUMN IF NOT EXISTS closing_hour smallint NOT NULL DEFAULT 23;

ALTER TABLE public.studios
  DROP CONSTRAINT IF EXISTS ck_studios_operating_hours;

ALTER TABLE public.studios
  ADD CONSTRAINT ck_studios_operating_hours
  CHECK (
    opening_hour >= 0 AND opening_hour <= 23
    AND closing_hour >= 1 AND closing_hour <= 24
    AND closing_hour > opening_hour
  );

-- ============================================================================
-- 2. INVOICE PARTIAL PAYMENTS & LIFECYCLE SAFEGUARDS
-- ============================================================================
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS amount_paid numeric NOT NULL DEFAULT 0;

-- Backfill existing paid invoices so amount_paid matches settled total
UPDATE public.invoices
SET amount_paid = amount
WHERE status = 'paid'
  AND amount_paid = 0;

ALTER TABLE public.invoices
  DROP CONSTRAINT IF EXISTS ck_invoices_status_valid,
  DROP CONSTRAINT IF EXISTS ck_invoices_amount_paid_bounds;

ALTER TABLE public.invoices
  ADD CONSTRAINT ck_invoices_status_valid
    CHECK (status IN ('unpaid', 'partially_paid', 'paid', 'refunded', 'cancelled')),
  ADD CONSTRAINT ck_invoices_amount_paid_bounds
    CHECK (amount_paid >= 0 AND amount_paid <= amount);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.invoices'::regclass
      AND conname = 'invoices_studio_id_id_key'
  ) THEN
    ALTER TABLE public.invoices
      ADD CONSTRAINT invoices_studio_id_id_key UNIQUE (studio_id, id);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.protect_paid_invoices()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF OLD.status = 'paid' THEN
    IF NEW.amount IS DISTINCT FROM OLD.amount THEN
      RAISE EXCEPTION 'Cannot change the amount of a paid invoice';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status != 'refunded' THEN
      RAISE EXCEPTION 'A paid invoice can only transition to refunded status';
    END IF;
  ELSIF OLD.status IN ('refunded', 'cancelled') THEN
    IF NEW.amount IS DISTINCT FROM OLD.amount OR NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Cannot modify a finalized % invoice', OLD.status;
    END IF;
  ELSIF OLD.status = 'partially_paid' THEN
    IF NEW.amount < OLD.amount_paid THEN
      RAISE EXCEPTION 'Invoice amount cannot be reduced below amount already paid';
    END IF;
    IF NEW.status = 'unpaid' AND NEW.amount_paid > 0 THEN
      RAISE EXCEPTION 'Cannot revert partially paid invoice with captured payments to unpaid';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.protect_paid_invoices() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.prevent_paid_invoice_deletion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF OLD.status IN ('paid', 'partially_paid', 'refunded') THEN
    RAISE EXCEPTION 'Cannot delete a paid, partially paid, or refunded invoice; void or refund it instead';
  END IF;
  RETURN OLD;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.prevent_paid_invoice_deletion() FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 3. APPEND-ONLY PAYMENTS LEDGER TABLE & RLS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id uuid NOT NULL REFERENCES public.studios(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL,
  artist_id uuid NOT NULL,
  amount numeric NOT NULL CHECK (amount > 0),
  method text NOT NULL CHECK (method IN ('cash', 'upi', 'bank_transfer', 'razorpay')),
  provider text NOT NULL DEFAULT 'manual' CHECK (provider IN ('manual', 'razorpay')),
  provider_order_id text,
  provider_payment_id text,
  reference text,
  status text NOT NULL DEFAULT 'captured' CHECK (status IN ('pending', 'captured', 'failed', 'refunded')),
  recorded_by uuid,
  paid_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT fk_payments_invoice
    FOREIGN KEY (studio_id, invoice_id)
    REFERENCES public.invoices(studio_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_payments_artist
    FOREIGN KEY (studio_id, artist_id)
    REFERENCES public.artists(studio_id, id)
    ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_provider_payment_id
  ON public.payments (provider, provider_payment_id)
  WHERE provider_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_studio_invoice_paid
  ON public.payments (studio_id, invoice_id, paid_at DESC);

CREATE INDEX IF NOT EXISTS idx_payments_studio_artist_paid
  ON public.payments (studio_id, artist_id, paid_at DESC);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Billing staff can view studio payments" ON public.payments;
DROP POLICY IF EXISTS "Artists can view own payments" ON public.payments;
DROP POLICY IF EXISTS "Billing staff can insert payments" ON public.payments;

CREATE POLICY "Billing staff can view studio payments"
  ON public.payments FOR SELECT TO authenticated
  USING (
    public.has_role_on_studio(
      studio_id,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role]
    )
  );

CREATE POLICY "Artists can view own payments"
  ON public.payments FOR SELECT TO authenticated
  USING (
    artist_id IN (
      SELECT id FROM public.artists WHERE profile_id = auth.uid()
    )
  );

CREATE POLICY "Billing staff can insert payments"
  ON public.payments FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role_on_studio(
      studio_id,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role]
    )
  );

REVOKE ALL ON TABLE public.payments FROM PUBLIC, anon;
GRANT SELECT, INSERT ON TABLE public.payments TO authenticated;

-- ============================================================================
-- 4. ATOMIC INVOICE PAYMENT RECORDING RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.record_invoice_payment(
  p_invoice_id uuid,
  p_amount numeric,
  p_method text,
  p_provider text DEFAULT 'manual',
  p_provider_order_id text DEFAULT NULL,
  p_provider_payment_id text DEFAULT NULL,
  p_reference text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_inv RECORD;
  v_existing_payment_id uuid;
  v_payment_id uuid;
  v_remaining numeric;
  v_new_paid numeric;
  v_next_status text;
  v_is_billing_staff boolean := false;
  v_is_linked_artist boolean := false;
BEGIN
  v_uid := auth.uid();

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  IF p_method NOT IN ('cash', 'upi', 'bank_transfer', 'razorpay') THEN
    RAISE EXCEPTION 'Invalid payment method: %', p_method;
  END IF;

  IF p_provider NOT IN ('manual', 'razorpay') THEN
    RAISE EXCEPTION 'Invalid payment provider: %', p_provider;
  END IF;

  -- Idempotency check for provider payments before mutating state
  IF p_provider_payment_id IS NOT NULL THEN
    SELECT id INTO v_existing_payment_id
    FROM public.payments
    WHERE provider = p_provider
      AND provider_payment_id = p_provider_payment_id
    LIMIT 1;

    IF v_existing_payment_id IS NOT NULL THEN
      RETURN v_existing_payment_id;
    END IF;
  END IF;

  SELECT * INTO v_inv
  FROM public.invoices
  WHERE id = p_invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  -- When invoked via authenticated user JWT, verify billing staff or owning customer (for razorpay)
  IF v_uid IS NOT NULL THEN
    v_is_billing_staff := public.has_role_on_studio(
      v_inv.studio_id,
      ARRAY['owner'::public.user_role, 'admin'::public.user_role]
    );
    SELECT EXISTS (
      SELECT 1 FROM public.artists
      WHERE id = v_inv.artist_id
        AND studio_id = v_inv.studio_id
        AND profile_id = v_uid
    ) INTO v_is_linked_artist;

    IF NOT v_is_billing_staff AND NOT (p_provider = 'razorpay' AND v_is_linked_artist) THEN
      RAISE EXCEPTION 'Forbidden: Insufficient privileges to record payment for this invoice';
    END IF;
  END IF;

  IF v_inv.status IN ('paid', 'refunded', 'cancelled') THEN
    RAISE EXCEPTION 'Cannot record payment against a % invoice', v_inv.status;
  END IF;

  v_remaining := v_inv.amount - v_inv.amount_paid;
  IF p_amount > v_remaining THEN
    RAISE EXCEPTION 'Payment amount (%) exceeds remaining invoice balance (%)', p_amount, v_remaining;
  END IF;

  INSERT INTO public.payments (
    studio_id,
    invoice_id,
    artist_id,
    amount,
    method,
    provider,
    provider_order_id,
    provider_payment_id,
    reference,
    status,
    recorded_by
  ) VALUES (
    v_inv.studio_id,
    v_inv.id,
    v_inv.artist_id,
    p_amount,
    p_method,
    p_provider,
    NULLIF(trim(p_provider_order_id), ''),
    NULLIF(trim(p_provider_payment_id), ''),
    NULLIF(trim(p_reference), ''),
    'captured',
    v_uid
  )
  RETURNING id INTO v_payment_id;

  v_new_paid := v_inv.amount_paid + p_amount;
  v_next_status := CASE
    WHEN v_new_paid >= v_inv.amount THEN 'paid'
    ELSE 'partially_paid'
  END;

  UPDATE public.invoices
  SET amount_paid = v_new_paid,
      status = v_next_status,
      updated_at = now()
  WHERE id = v_inv.id;

  INSERT INTO public.audit_logs (studio_id, user_id, action, entity_type, entity_id, details)
  VALUES (
    v_inv.studio_id,
    v_uid,
    'payment_recorded',
    'invoice',
    v_inv.id,
    jsonb_build_object(
      'payment_id', v_payment_id,
      'amount', p_amount,
      'method', p_method,
      'provider', p_provider,
      'new_status', v_next_status
    )
  );

  RETURN v_payment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_invoice_payment(uuid, numeric, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_invoice_payment(uuid, numeric, text, text, text, text, text) TO authenticated, service_role;

-- ============================================================================
-- 5. CUSTOMER ELIGIBLE BOOKING CANCELLATION RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cancel_customer_booking(
  p_booking_id uuid
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_booking RECORD;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT b.*, a.profile_id AS artist_profile_id
  INTO v_booking
  FROM public.bookings b
  JOIN public.artists a ON a.studio_id = b.studio_id AND a.id = b.artist_id
  WHERE b.id = p_booking_id
  FOR UPDATE OF b;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found';
  END IF;

  IF v_booking.artist_profile_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Forbidden: You can only cancel your own booking requests';
  END IF;

  IF v_booking.status NOT IN ('pending', 'confirmed') THEN
    RAISE EXCEPTION 'Only pending or confirmed future bookings can be cancelled';
  END IF;

  IF v_booking.start_time <= now() THEN
    RAISE EXCEPTION 'Cannot cancel a booking that has already started or passed';
  END IF;

  UPDATE public.bookings
  SET status = 'cancelled',
      updated_at = now()
  WHERE id = v_booking.id;

  INSERT INTO public.audit_logs (studio_id, user_id, action, entity_type, entity_id, details)
  VALUES (
    v_booking.studio_id,
    v_uid,
    'customer_booking_cancelled',
    'booking',
    v_booking.id,
    jsonb_build_object('previous_status', v_booking.status)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_customer_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_customer_booking(uuid) TO authenticated;

COMMIT;
