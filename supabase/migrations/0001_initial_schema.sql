-- ==============================================================================
-- RentLedger — Initial Database Schema, Functions, Triggers & Strict RLS
-- All monetary values use NUMERIC(12,2) — never floating point.
-- No hard deletes allowed on financial records (payments, allocations, logs).
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------------------------
-- 1. ENUMS
-- ------------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('admin', 'tenant');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.occupancy_status AS ENUM ('occupied', 'vacant');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.tenant_status AS ENUM ('active', 'inactive');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.rent_status AS ENUM ('paid', 'partial', 'pending', 'overdue');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_method AS ENUM ('cash', 'gpay', 'phonepe', 'bank_transfer', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.reminder_status AS ENUM ('sent', 'delivered', 'read', 'failed', 'preview', 'skipped');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ------------------------------------------------------------------------------
-- 2. TABLES (8 core tables)
-- ------------------------------------------------------------------------------

-- 2.1 profiles (linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) > 0),
  phone TEXT NOT NULL UNIQUE,
  role public.user_role NOT NULL DEFAULT 'tenant',
  admin_label TEXT, -- e.g. 'Father', 'Mother'
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.2 houses
CREATE TABLE IF NOT EXISTS public.houses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  house_number TEXT NOT NULL UNIQUE,
  house_name TEXT NOT NULL,
  monthly_rent NUMERIC(12,2) NOT NULL CHECK (monthly_rent >= 0),
  due_day SMALLINT NOT NULL CHECK (due_day BETWEEN 1 AND 28),
  address TEXT NOT NULL DEFAULT '',
  occupancy_status public.occupancy_status NOT NULL DEFAULT 'vacant',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.3 tenants (historical tenants allowed; partial unique index enforces 1 active tenant/house)
CREATE TABLE IF NOT EXISTS public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE RESTRICT,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) > 0),
  phone TEXT NOT NULL,
  alternate_phone TEXT,
  monthly_rent NUMERIC(12,2) NOT NULL CHECK (monthly_rent >= 0),
  joining_date DATE NOT NULL,
  exit_date DATE,
  due_day SMALLINT NOT NULL CHECK (due_day BETWEEN 1 AND 28),
  status public.tenant_status NOT NULL DEFAULT 'active',
  whatsapp_reminders_enabled BOOLEAN NOT NULL DEFAULT true,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_tenant_per_house
  ON public.tenants (house_id)
  WHERE status = 'active';

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_tenant_phone
  ON public.tenants (phone)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_tenants_profile_id ON public.tenants(profile_id);
CREATE INDEX IF NOT EXISTS idx_tenants_house_id ON public.tenants(house_id);

-- 2.4 rent_records (snapshots expected_amount so future rent changes never alter history)
CREATE TABLE IF NOT EXISTS public.rent_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE RESTRICT,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  billing_month DATE NOT NULL CHECK (EXTRACT(DAY FROM billing_month) = 1),
  expected_amount NUMERIC(12,2) NOT NULL CHECK (expected_amount >= 0),
  paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  due_date DATE NOT NULL,
  status public.rent_status NOT NULL DEFAULT 'pending',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, billing_month)
);

CREATE INDEX IF NOT EXISTS idx_rent_records_house_month ON public.rent_records(house_id, billing_month);
CREATE INDEX IF NOT EXISTS idx_rent_records_tenant_status ON public.rent_records(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_rent_records_due_date ON public.rent_records(due_date);

-- 2.5 payments (immutable ledger; reversals are new rows with is_reversal = true)
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number TEXT NOT NULL UNIQUE,
  house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE RESTRICT,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  amount NUMERIC(12,2) NOT NULL CHECK (amount <> 0),
  payment_date DATE NOT NULL,
  payment_method public.payment_method NOT NULL,
  reference_number TEXT,
  notes TEXT NOT NULL DEFAULT '',
  recorded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  recorded_by_name TEXT NOT NULL,
  is_reversal BOOLEAN NOT NULL DEFAULT false,
  reverses_payment_id UUID REFERENCES public.payments(id) ON DELETE RESTRICT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_reversal_sign CHECK (
    (is_reversal = false AND amount > 0 AND reverses_payment_id IS NULL)
    OR
    (is_reversal = true AND amount < 0 AND reverses_payment_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_reversal_per_payment
  ON public.payments (reverses_payment_id)
  WHERE reverses_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_tenant_date ON public.payments(tenant_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_payments_house_date ON public.payments(house_id, payment_date DESC);

-- 2.6 payment_allocations (M:N between payments and rent_records)
CREATE TABLE IF NOT EXISTS public.payment_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  rent_record_id UUID NOT NULL REFERENCES public.rent_records(id) ON DELETE RESTRICT,
  allocated_amount NUMERIC(12,2) NOT NULL CHECK (allocated_amount <> 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_allocations_payment_id ON public.payment_allocations(payment_id);
CREATE INDEX IF NOT EXISTS idx_allocations_rent_record_id ON public.payment_allocations(rent_record_id);

-- 2.7 reminder_logs
CREATE TABLE IF NOT EXISTS public.reminder_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE RESTRICT,
  rent_record_ids UUID[] NOT NULL DEFAULT '{}',
  reminder_cycle TEXT NOT NULL, -- e.g. '2026-12:due_day', '2026-12:plus_3', '2026-12:plus_7', '2026-12:monthly_followup', 'manual:...'
  trigger_type TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_type IN ('automated', 'manual')),
  channel TEXT NOT NULL DEFAULT 'whatsapp_cloud_api',
  status public.reminder_status NOT NULL,
  outstanding_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  message_body TEXT NOT NULL,
  provider_message_id TEXT,
  error_message TEXT,
  sent_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_automated_reminder_cycle
  ON public.reminder_logs (tenant_id, reminder_cycle)
  WHERE trigger_type = 'automated' AND status IN ('sent', 'delivered', 'read');

CREATE INDEX IF NOT EXISTS idx_reminder_logs_tenant_created ON public.reminder_logs(tenant_id, created_at DESC);

-- 2.8 audit_logs (immutable append-only log)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  old_data JSONB,
  new_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

-- Sequence for human-readable receipt numbers
CREATE SEQUENCE IF NOT EXISTS public.receipt_number_seq START 1001;

-- ------------------------------------------------------------------------------
-- 3. UPDATED_AT TRIGGER
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated ON public.profiles;
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_houses_updated ON public.houses;
CREATE TRIGGER trg_houses_updated BEFORE UPDATE ON public.houses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_tenants_updated ON public.tenants;
CREATE TRIGGER trg_tenants_updated BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_rent_records_updated ON public.rent_records;
CREATE TRIGGER trg_rent_records_updated BEFORE UPDATE ON public.rent_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 4. SECURITY HELPER FUNCTIONS
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.recalculate_rent_record(p_rent_record_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expected NUMERIC(12,2);
  v_due_date DATE;
  v_paid NUMERIC(12,2);
  v_status public.rent_status;
BEGIN
  SELECT expected_amount, due_date
    INTO v_expected, v_due_date
  FROM public.rent_records
  WHERE id = p_rent_record_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT GREATEST(COALESCE(SUM(allocated_amount), 0), 0)
    INTO v_paid
  FROM public.payment_allocations
  WHERE rent_record_id = p_rent_record_id;

  IF v_paid >= v_expected THEN
    v_status := 'paid';
  ELSIF v_paid > 0 AND CURRENT_DATE > v_due_date THEN
    v_status := 'overdue';
  ELSIF v_paid > 0 THEN
    v_status := 'partial';
  ELSIF CURRENT_DATE > v_due_date THEN
    v_status := 'overdue';
  ELSE
    v_status := 'pending';
  END IF;

  UPDATE public.rent_records
  SET paid_amount = v_paid,
      status = v_status
  WHERE id = p_rent_record_id;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. ATOMIC RPC FUNCTIONS (Financial Integrity)
-- ------------------------------------------------------------------------------

-- 5.1 Record payment with explicit per-month allocations
CREATE OR REPLACE FUNCTION public.record_payment_with_allocations(
  p_tenant_id UUID,
  p_amount NUMERIC(12,2),
  p_payment_date DATE,
  p_payment_method public.payment_method,
  p_allocations JSONB, -- [{"rent_record_id":"uuid","allocated_amount":8000.00}, ...]
  p_reference_number TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT '',
  p_recorded_by_id UUID DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID;
  v_actor_name TEXT;
  v_house_id UUID;
  v_total_alloc NUMERIC(12,2) := 0;
  v_item JSONB;
  v_rr_id UUID;
  v_alloc_amt NUMERIC(12,2);
  v_rr_expected NUMERIC(12,2);
  v_rr_paid NUMERIC(12,2);
  v_rr_tenant UUID;
  v_receipt TEXT;
  v_payment public.payments;
  v_dup_count INT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: only active admins can record payments.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero.';
  END IF;

  IF p_allocations IS NULL OR jsonb_array_length(p_allocations) = 0 THEN
    RAISE EXCEPTION 'At least one explicit rent month allocation is required.';
  END IF;

  -- Idempotency guard
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_payment FROM public.payments WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_payment;
    END IF;
  END IF;

  -- Resolve recording admin (Father / Mother)
  v_actor_id := COALESCE(p_recorded_by_id, auth.uid());
  SELECT full_name INTO v_actor_name
  FROM public.profiles
  WHERE id = v_actor_id AND role = 'admin' AND is_active = true;

  IF v_actor_name IS NULL THEN
    RAISE EXCEPTION 'Invalid recording admin selected.';
  END IF;

  -- Resolve tenant and house
  SELECT house_id INTO v_house_id
  FROM public.tenants
  WHERE id = p_tenant_id;

  IF v_house_id IS NULL THEN
    RAISE EXCEPTION 'Tenant not found.';
  END IF;

  -- Duplicate reference check
  IF p_reference_number IS NOT NULL AND trim(p_reference_number) <> '' THEN
    SELECT COUNT(*) INTO v_dup_count
    FROM public.payments
    WHERE tenant_id = p_tenant_id
      AND reference_number = trim(p_reference_number)
      AND is_reversal = false;
    IF v_dup_count > 0 THEN
      RAISE EXCEPTION 'Duplicate transaction reference number detected for this tenant.';
    END IF;
  END IF;

  -- Validate every allocation before inserting
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_allocations)
  LOOP
    v_rr_id := (v_item->>'rent_record_id')::UUID;
    v_alloc_amt := ROUND((v_item->>'allocated_amount')::NUMERIC, 2);

    IF v_alloc_amt <= 0 THEN
      RAISE EXCEPTION 'Each allocation amount must be positive.';
    END IF;

    SELECT tenant_id, expected_amount, paid_amount
      INTO v_rr_tenant, v_rr_expected, v_rr_paid
    FROM public.rent_records
    WHERE id = v_rr_id
    FOR UPDATE;

    IF v_rr_tenant IS NULL THEN
      RAISE EXCEPTION 'Rent record % not found.', v_rr_id;
    END IF;

    IF v_rr_tenant <> p_tenant_id THEN
      RAISE EXCEPTION 'Rent record does not belong to selected tenant.';
    END IF;

    IF v_alloc_amt > (v_rr_expected - v_rr_paid) THEN
      RAISE EXCEPTION 'Allocation (%) exceeds remaining balance (%) for rent record %.',
        v_alloc_amt, (v_rr_expected - v_rr_paid), v_rr_id;
    END IF;

    v_total_alloc := v_total_alloc + v_alloc_amt;
  END LOOP;

  IF v_total_alloc <> ROUND(p_amount, 2) THEN
    RAISE EXCEPTION 'Total allocated (%) must equal payment amount (%).', v_total_alloc, p_amount;
  END IF;

  -- Generate receipt number: RL-YYYYMM-XXXX
  v_receipt := 'RL-' || to_char(p_payment_date, 'YYYYMM') || '-' ||
               lpad(nextval('public.receipt_number_seq')::TEXT, 4, '0');

  INSERT INTO public.payments (
    receipt_number, house_id, tenant_id, amount, payment_date,
    payment_method, reference_number, notes, recorded_by, recorded_by_name,
    is_reversal, idempotency_key
  )
  VALUES (
    v_receipt, v_house_id, p_tenant_id, ROUND(p_amount, 2), p_payment_date,
    p_payment_method, NULLIF(trim(COALESCE(p_reference_number, '')), ''),
    COALESCE(p_notes, ''), v_actor_id, v_actor_name,
    false, p_idempotency_key
  )
  RETURNING * INTO v_payment;

  -- Insert allocations & update rent record statuses
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_allocations)
  LOOP
    v_rr_id := (v_item->>'rent_record_id')::UUID;
    v_alloc_amt := ROUND((v_item->>'allocated_amount')::NUMERIC, 2);

    INSERT INTO public.payment_allocations (payment_id, rent_record_id, allocated_amount)
    VALUES (v_payment.id, v_rr_id, v_alloc_amt);

    PERFORM public.recalculate_rent_record(v_rr_id);
  END LOOP;

  INSERT INTO public.audit_logs (actor_id, actor_name, action, entity_type, entity_id, new_data)
  VALUES (
    v_actor_id,
    v_actor_name,
    'RECORD_PAYMENT',
    'payment',
    v_payment.id,
    jsonb_build_object(
      'receipt_number', v_payment.receipt_number,
      'tenant_id', p_tenant_id,
      'amount', v_payment.amount,
      'payment_method', p_payment_method,
      'allocations', p_allocations
    )
  );

  RETURN v_payment;
END;
$$;

-- 5.2 Reverse payment (never delete historical payments!)
CREATE OR REPLACE FUNCTION public.reverse_payment(
  p_payment_id UUID,
  p_reason TEXT
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_orig public.payments;
  v_rev public.payments;
  v_alloc RECORD;
  v_actor_name TEXT;
  v_receipt TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: only active admins can reverse payments.';
  END IF;

  IF p_reason IS NULL OR char_length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'A clear reversal reason is required.';
  END IF;

  SELECT * INTO v_orig FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found.';
  END IF;

  IF v_orig.is_reversal THEN
    RAISE EXCEPTION 'Cannot reverse a reversal transaction.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.payments WHERE reverses_payment_id = p_payment_id) THEN
    RAISE EXCEPTION 'This payment has already been reversed.';
  END IF;

  SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = auth.uid();
  v_receipt := 'REV-' || v_orig.receipt_number;

  INSERT INTO public.payments (
    receipt_number, house_id, tenant_id, amount, payment_date,
    payment_method, reference_number, notes, recorded_by, recorded_by_name,
    is_reversal, reverses_payment_id
  )
  VALUES (
    v_receipt, v_orig.house_id, v_orig.tenant_id, -v_orig.amount, CURRENT_DATE,
    v_orig.payment_method, v_orig.reference_number,
    'REVERSAL of ' || v_orig.receipt_number || ': ' || trim(p_reason),
    auth.uid(), v_actor_name, true, v_orig.id
  )
  RETURNING * INTO v_rev;

  FOR v_alloc IN
    SELECT rent_record_id, allocated_amount
    FROM public.payment_allocations
    WHERE payment_id = v_orig.id
  LOOP
    INSERT INTO public.payment_allocations (payment_id, rent_record_id, allocated_amount)
    VALUES (v_rev.id, v_alloc.rent_record_id, -v_alloc.allocated_amount);

    PERFORM public.recalculate_rent_record(v_alloc.rent_record_id);
  END LOOP;

  INSERT INTO public.audit_logs (actor_id, actor_name, action, entity_type, entity_id, old_data, new_data)
  VALUES (
    auth.uid(),
    v_actor_name,
    'REVERSE_PAYMENT',
    'payment',
    v_orig.id,
    to_jsonb(v_orig),
    jsonb_build_object('reversal_id', v_rev.id, 'reason', trim(p_reason))
  );

  RETURN v_rev;
END;
$$;

-- 5.3 Generate monthly rent records for active tenants (idempotent)
CREATE OR REPLACE FUNCTION public.generate_monthly_rent_records(p_billing_month DATE)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month DATE := date_trunc('month', p_billing_month)::DATE;
  v_tenant RECORD;
  v_due_date DATE;
  v_status public.rent_status;
  v_created INT := 0;
BEGIN
  FOR v_tenant IN
    SELECT id, house_id, monthly_rent, due_day
    FROM public.tenants
    WHERE status = 'active'
      AND joining_date <= (v_month + INTERVAL '1 month - 1 day')::DATE
  LOOP
    v_due_date := v_month + (v_tenant.due_day - 1);
    v_status := CASE WHEN CURRENT_DATE > v_due_date THEN 'overdue' ELSE 'pending' END;

    INSERT INTO public.rent_records (
      house_id, tenant_id, billing_month, expected_amount, paid_amount, due_date, status
    )
    VALUES (
      v_tenant.house_id, v_tenant.id, v_month, v_tenant.monthly_rent, 0, v_due_date, v_status
    )
    ON CONFLICT (tenant_id, billing_month) DO NOTHING;

    IF FOUND THEN
      v_created := v_created + 1;
    END IF;
  END LOOP;

  RETURN v_created;
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY (RLS) — STRICT ENFORCEMENT
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.houses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- profiles
CREATE POLICY "profiles_select_admin_or_self" ON public.profiles
  FOR SELECT TO authenticated
  USING (public.is_admin() OR id = auth.uid());

CREATE POLICY "profiles_insert_admin" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "profiles_update_admin" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- houses
CREATE POLICY "houses_select_admin_or_assigned_tenant" ON public.houses
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.tenants t
      WHERE t.house_id = houses.id AND t.profile_id = auth.uid() AND t.status = 'active'
    )
  );

CREATE POLICY "houses_insert_admin" ON public.houses
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());

CREATE POLICY "houses_update_admin" ON public.houses
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- tenants
CREATE POLICY "tenants_select_admin_or_self" ON public.tenants
  FOR SELECT TO authenticated
  USING (public.is_admin() OR profile_id = auth.uid());

CREATE POLICY "tenants_insert_admin" ON public.tenants
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());

CREATE POLICY "tenants_update_admin" ON public.tenants
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- rent_records
CREATE POLICY "rent_records_select_admin_or_self" ON public.rent_records
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.tenants t
      WHERE t.id = rent_records.tenant_id AND t.profile_id = auth.uid()
    )
  );

CREATE POLICY "rent_records_insert_admin" ON public.rent_records
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());

CREATE POLICY "rent_records_update_admin" ON public.rent_records
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- payments (NO UPDATE, NO DELETE — immutable ledger! Use reverse_payment RPC.)
CREATE POLICY "payments_select_admin_or_self" ON public.payments
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.tenants t
      WHERE t.id = payments.tenant_id AND t.profile_id = auth.uid()
    )
  );

CREATE POLICY "payments_insert_admin" ON public.payments
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());

-- payment_allocations (NO UPDATE, NO DELETE — immutable ledger!)
CREATE POLICY "allocations_select_admin_or_self" ON public.payment_allocations
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.payments p
      JOIN public.tenants t ON t.id = p.tenant_id
      WHERE p.id = payment_allocations.payment_id AND t.profile_id = auth.uid()
    )
  );

CREATE POLICY "allocations_insert_admin" ON public.payment_allocations
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());

-- reminder_logs (ADMIN ONLY — tenants must not see admin reminder logs)
CREATE POLICY "reminder_logs_admin_select" ON public.reminder_logs
  FOR SELECT TO authenticated USING (public.is_admin());

CREATE POLICY "reminder_logs_admin_insert" ON public.reminder_logs
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());

-- audit_logs (ADMIN READ + INSERT ONLY — append-only)
CREATE POLICY "audit_logs_admin_select" ON public.audit_logs
  FOR SELECT TO authenticated USING (public.is_admin());

CREATE POLICY "audit_logs_admin_insert" ON public.audit_logs
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());

-- Revoke public/anon privileges explicitly
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;
