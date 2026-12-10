import { execFileSync } from 'node:child_process';
import process from 'node:process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

// 1. Safety Check: Execute local target verification preflight first
export function runPreflightCheck() {
  console.log('\x1b[34m[SEED PREFLIGHT]\x1b[0m Running verify-local-target.mjs preflight check...');
  try {
    execFileSync(process.execPath, [path.join(PROJECT_ROOT, 'scripts', 'verify-local-target.mjs')], {
      stdio: 'inherit',
      cwd: PROJECT_ROOT,
    });
  } catch (e) {
    console.error('\x1b[31m[SEED PREFLIGHT FATAL]\x1b[0m Safety check failed. Aborting seed execution.');
    throw new Error('Local target preflight safety check failed.');
  }
}

/**
 * Deterministic Demo Identifiers (RFC 4122 UUID v5 namespace style constants)
 * Using stable UUIDs guarantees 100% idempotency across re-runs.
 */
export const DEMO_IDS = {
  OWNER_USER: '00000000-0000-0000-0000-000000000001',
  STUDIO: '10000000-0000-0000-0000-000000000001',
  ROOMS: {
    STUDIO_A: '20000000-0000-0000-0000-000000000001',
    STUDIO_B: '20000000-0000-0000-0000-000000000002',
    VOCAL_BOOTH: '20000000-0000-0000-0000-000000000003',
  },
  ARTISTS: {
    PRIYA: '30000000-0000-0000-0000-000000000001',
    KARTHIK: '30000000-0000-0000-0000-000000000002',
    MEERA: '30000000-0000-0000-0000-000000000003',
    RAVI: '30000000-0000-0000-0000-000000000004',
  },
  BOOKINGS: {
    B1: '40000000-0000-0000-0000-000000000001',
    B2: '40000000-0000-0000-0000-000000000002',
    B3: '40000000-0000-0000-0000-000000000003',
    B4: '40000000-0000-0000-0000-000000000004',
    B5: '40000000-0000-0000-0000-000000000005',
    B6: '40000000-0000-0000-0000-000000000006',
  },
  PROJECTS: {
    P1: '50000000-0000-0000-0000-000000000001',
    P2: '50000000-0000-0000-0000-000000000002',
    P3: '50000000-0000-0000-0000-000000000003',
  },
  STAGE_E: {
    USERS: {
      ADMIN: '00000000-0000-0000-0000-000000000002',
      ENGINEER: '00000000-0000-0000-0000-000000000003',
      CUSTOMER_PRIYA: '00000000-0000-0000-0000-000000000004',
      CUSTOMER_RHEA: '00000000-0000-0000-0000-000000000005',
      CUSTOMER_MEERA: '00000000-0000-0000-0000-000000000006',
    },
    ACCESS_REQUESTS: {
      PRIYA: '60000000-0000-0000-0000-000000000001',
      RHEA: '60000000-0000-0000-0000-000000000002',
      MEERA: '60000000-0000-0000-0000-000000000003',
    },
    UPCOMING_BOOKINGS: {
      B7_CONFIRMED: '40000000-0000-0000-0000-000000000007',
      B8_PENDING: '40000000-0000-0000-0000-000000000008',
    },
    INVOICES: {
      UNPAID: '70000000-0000-0000-0000-000000000001',
      PARTIAL: '70000000-0000-0000-0000-000000000002',
      PAID: '70000000-0000-0000-0000-000000000003',
      REFUNDED: '70000000-0000-0000-0000-000000000004',
    },
    PAYMENTS: {
      PARTIAL_1: '80000000-0000-0000-0000-000000000001',
      PAID_1: '80000000-0000-0000-0000-000000000002',
    },
    DELIVERABLES: {
      MASTER: '90000000-0000-0000-0000-000000000001',
      INSTRUMENTAL: '90000000-0000-0000-0000-000000000002',
      STEMS: '90000000-0000-0000-0000-000000000003',
      RADIO_EDIT: '90000000-0000-0000-0000-000000000004',
    },
    INTERACTIONS: {
      I1: 'a0000000-0000-0000-0000-000000000001',
      I2: 'a0000000-0000-0000-0000-000000000002',
    },
    AUDIO_ANALYSES: {
      A1: 'b0000000-0000-0000-0000-000000000001',
    },
  },
};

/**
 * Generates the deterministic, idempotent SQL payload for demo seeding.
 * Executes inside an atomic transaction (BEGIN ... COMMIT).
 */
export function generateSeedSql() {
  return `
BEGIN;

-- ============================================================================
-- 0. TRANSACTION-SCOPED TABLE LOCKS (SHARE ROW EXCLUSIVE MODE)
-- Strictly ordered to prevent deadlocks across concurrent database transactions.
-- Conflicts with concurrent writes (INSERT/UPDATE/DELETE) to eliminate check-then-upsert races.
-- Preserves concurrent SELECT queries (ACCESS SHARE) for uninterrupted application reads.
-- Automatically released upon COMMIT or ROLLBACK.
-- ============================================================================
LOCK TABLE
  auth.users,
  public.profiles,
  public.studios,
  public.studio_memberships,
  public.rooms,
  public.artists,
  public.bookings,
  public.projects
IN SHARE ROW EXCLUSIVE MODE;

-- ============================================================================
-- 0.1 TRANSACTION-LEVEL ADVISORY LOCK (Secondary defense against concurrent seed runners)
-- ============================================================================
SELECT pg_advisory_xact_lock(('x' || substr(md5('seed:muzico-studios-demo'), 1, 16))::bit(64)::bigint);

-- ============================================================================
-- 0.2 STRICT COLLISION SAFETY CHECKS (Null-Safe IS DISTINCT FROM guards)
-- ============================================================================
DO $$
DECLARE
  v_rec RECORD;
BEGIN
  -- ==========================================================================
  -- 0.2.1 Check auth.users demo owner ID & email (Null-safe IS DISTINCT FROM)
  -- ==========================================================================
  FOR v_rec IN (
    SELECT id, email FROM auth.users 
    WHERE id = '${DEMO_IDS.OWNER_USER}'::uuid OR email = 'owner@muzico.in'
  ) LOOP
    IF v_rec.id IS DISTINCT FROM '${DEMO_IDS.OWNER_USER}'::uuid OR v_rec.email IS DISTINCT FROM 'owner@muzico.in' THEN
      RAISE EXCEPTION 'COLLISION: auth.users conflict for ID % or email %', v_rec.id, v_rec.email;
    END IF;
  END LOOP;

  -- ==========================================================================
  -- 0.2.2 Check public.profiles demo owner ID & identity (Null-safe IS DISTINCT FROM)
  -- ==========================================================================
  FOR v_rec IN (
    SELECT id, full_name FROM public.profiles 
    WHERE id = '${DEMO_IDS.OWNER_USER}'::uuid
  ) LOOP
    IF v_rec.full_name IS DISTINCT FROM 'Darshan Reddy (Muzico Owner)' THEN
      RAISE EXCEPTION 'COLLISION: public.profiles ID % belongs to non-demo profile (full_name: %)', 
        v_rec.id, v_rec.full_name;
    END IF;
  END LOOP;

  -- ==========================================================================
  -- 0.2.3 Check public.studios demo studio ID & slug (Null-safe IS DISTINCT FROM)
  -- ==========================================================================
  FOR v_rec IN (
    SELECT id, slug FROM public.studios
    WHERE id = '${DEMO_IDS.STUDIO}'::uuid OR slug = 'muzico-studios-demo'
  ) LOOP
    IF v_rec.id IS DISTINCT FROM '${DEMO_IDS.STUDIO}'::uuid OR v_rec.slug IS DISTINCT FROM 'muzico-studios-demo' THEN
      RAISE EXCEPTION 'COLLISION: public.studios conflict for ID % or slug %', v_rec.id, v_rec.slug;
    END IF;
  END LOOP;

  -- ==========================================================================
  -- 0.2.4 Check public.studio_memberships (Null-safe IS DISTINCT FROM)
  -- Prevent silent role promotion and cross-studio membership hijacking
  -- ==========================================================================
  FOR v_rec IN (
    SELECT studio_id, user_id, role FROM public.studio_memberships
    WHERE studio_id = '${DEMO_IDS.STUDIO}'::uuid OR user_id = '${DEMO_IDS.OWNER_USER}'::uuid
  ) LOOP
    IF v_rec.studio_id IS DISTINCT FROM '${DEMO_IDS.STUDIO}'::uuid THEN
      RAISE EXCEPTION 'COLLISION: public.studio_memberships demo owner user % already belongs to another studio %',
        v_rec.user_id, v_rec.studio_id;
    END IF;

    IF v_rec.user_id IS DISTINCT FROM '${DEMO_IDS.OWNER_USER}'::uuid AND v_rec.role = 'owner'::public.user_role THEN
      RAISE EXCEPTION 'COLLISION: public.studio_memberships demo studio % already has another owner %',
        v_rec.studio_id, v_rec.user_id;
    END IF;

    IF v_rec.studio_id = '${DEMO_IDS.STUDIO}'::uuid 
       AND v_rec.user_id = '${DEMO_IDS.OWNER_USER}'::uuid 
       AND v_rec.role IS DISTINCT FROM 'owner'::public.user_role THEN
      RAISE EXCEPTION 'COLLISION: public.studio_memberships role conflict for user % in studio %: existing role is % (cannot silently promote to owner)',
        v_rec.user_id, v_rec.studio_id, v_rec.role;
    END IF;
  END LOOP;

  -- ==========================================================================
  -- 0.2.5 Check public.rooms (all 3 deterministic room IDs & names, Null-safe)
  -- ==========================================================================
  FOR v_rec IN (
    SELECT r.id, r.studio_id, r.name, exp.expected_name
    FROM public.rooms r
    JOIN (VALUES
      ('${DEMO_IDS.ROOMS.STUDIO_A}'::uuid, 'Studio A — Main Live Room'),
      ('${DEMO_IDS.ROOMS.STUDIO_B}'::uuid, 'Studio B — Mixing & Mastering Suite'),
      ('${DEMO_IDS.ROOMS.VOCAL_BOOTH}'::uuid, 'Vocal Booth')
    ) AS exp(expected_id, expected_name) ON r.id = exp.expected_id
  ) LOOP
    IF v_rec.studio_id IS DISTINCT FROM '${DEMO_IDS.STUDIO}'::uuid 
       OR v_rec.name IS DISTINCT FROM v_rec.expected_name THEN
      RAISE EXCEPTION 'COLLISION: public.rooms ID % belongs to non-demo room (studio: %, name: %)', 
        v_rec.id, v_rec.studio_id, v_rec.name;
    END IF;
  END LOOP;

  FOR v_rec IN (
    SELECT r.id, r.name
    FROM public.rooms r
    JOIN (VALUES
      ('${DEMO_IDS.ROOMS.STUDIO_A}'::uuid, 'Studio A — Main Live Room'),
      ('${DEMO_IDS.ROOMS.STUDIO_B}'::uuid, 'Studio B — Mixing & Mastering Suite'),
      ('${DEMO_IDS.ROOMS.VOCAL_BOOTH}'::uuid, 'Vocal Booth')
    ) AS exp(expected_id, expected_name) ON r.name = exp.expected_name
    WHERE r.studio_id = '${DEMO_IDS.STUDIO}'::uuid AND r.id IS DISTINCT FROM exp.expected_id
  ) LOOP
    RAISE EXCEPTION 'COLLISION: public.rooms name % in demo studio belongs to non-demo ID %', v_rec.name, v_rec.id;
  END LOOP;

  -- ==========================================================================
  -- 0.2.6 Check public.artists (all 4 deterministic artist IDs & emails, Null-safe)
  -- ==========================================================================
  FOR v_rec IN (
    SELECT a.id, a.studio_id, a.email, exp.expected_email
    FROM public.artists a
    JOIN (VALUES
      ('${DEMO_IDS.ARTISTS.PRIYA}'::uuid, 'priya.sharma@demo-artists.in'),
      ('${DEMO_IDS.ARTISTS.KARTHIK}'::uuid, 'karthik.raman@demo-artists.in'),
      ('${DEMO_IDS.ARTISTS.MEERA}'::uuid, 'meera.nambiar@demo-artists.in'),
      ('${DEMO_IDS.ARTISTS.RAVI}'::uuid, 'ravi.teja@demo-artists.in')
    ) AS exp(expected_id, expected_email) ON a.id = exp.expected_id
  ) LOOP
    IF v_rec.studio_id IS DISTINCT FROM '${DEMO_IDS.STUDIO}'::uuid 
       OR v_rec.email IS DISTINCT FROM v_rec.expected_email THEN
      RAISE EXCEPTION 'COLLISION: public.artists ID % belongs to non-demo artist (studio: %, email: %)', 
        v_rec.id, v_rec.studio_id, v_rec.email;
    END IF;
  END LOOP;

  FOR v_rec IN (
    SELECT a.id, a.email
    FROM public.artists a
    JOIN (VALUES
      ('${DEMO_IDS.ARTISTS.PRIYA}'::uuid, 'priya.sharma@demo-artists.in'),
      ('${DEMO_IDS.ARTISTS.KARTHIK}'::uuid, 'karthik.raman@demo-artists.in'),
      ('${DEMO_IDS.ARTISTS.MEERA}'::uuid, 'meera.nambiar@demo-artists.in'),
      ('${DEMO_IDS.ARTISTS.RAVI}'::uuid, 'ravi.teja@demo-artists.in')
    ) AS exp(expected_id, expected_email) ON a.email = exp.expected_email
    WHERE a.studio_id = '${DEMO_IDS.STUDIO}'::uuid AND a.id IS DISTINCT FROM exp.expected_id
  ) LOOP
    RAISE EXCEPTION 'COLLISION: public.artists email % in demo studio belongs to non-demo ID %', v_rec.email, v_rec.id;
  END LOOP;

  -- ==========================================================================
  -- 0.2.7 Check public.bookings (all 6 deterministic booking IDs, rooms & artists, Null-safe)
  -- ==========================================================================
  FOR v_rec IN (
    SELECT b.id, b.studio_id, b.room_id, b.artist_id, exp.expected_room_id, exp.expected_artist_id
    FROM public.bookings b
    JOIN (VALUES
      ('${DEMO_IDS.BOOKINGS.B1}'::uuid, '${DEMO_IDS.ROOMS.STUDIO_A}'::uuid, '${DEMO_IDS.ARTISTS.PRIYA}'::uuid),
      ('${DEMO_IDS.BOOKINGS.B2}'::uuid, '${DEMO_IDS.ROOMS.STUDIO_A}'::uuid, '${DEMO_IDS.ARTISTS.KARTHIK}'::uuid),
      ('${DEMO_IDS.BOOKINGS.B3}'::uuid, '${DEMO_IDS.ROOMS.STUDIO_B}'::uuid, '${DEMO_IDS.ARTISTS.MEERA}'::uuid),
      ('${DEMO_IDS.BOOKINGS.B4}'::uuid, '${DEMO_IDS.ROOMS.STUDIO_B}'::uuid, '${DEMO_IDS.ARTISTS.PRIYA}'::uuid),
      ('${DEMO_IDS.BOOKINGS.B5}'::uuid, '${DEMO_IDS.ROOMS.VOCAL_BOOTH}'::uuid, '${DEMO_IDS.ARTISTS.RAVI}'::uuid),
      ('${DEMO_IDS.BOOKINGS.B6}'::uuid, '${DEMO_IDS.ROOMS.VOCAL_BOOTH}'::uuid, '${DEMO_IDS.ARTISTS.MEERA}'::uuid)
    ) AS exp(expected_id, expected_room_id, expected_artist_id) ON b.id = exp.expected_id
  ) LOOP
    IF v_rec.studio_id IS DISTINCT FROM '${DEMO_IDS.STUDIO}'::uuid 
       OR v_rec.room_id IS DISTINCT FROM v_rec.expected_room_id 
       OR v_rec.artist_id IS DISTINCT FROM v_rec.expected_artist_id THEN
      RAISE EXCEPTION 'COLLISION: public.bookings ID % belongs to non-demo booking (studio: %, room: %, artist: %)',
        v_rec.id, v_rec.studio_id, v_rec.room_id, v_rec.artist_id;
    END IF;
  END LOOP;

  -- ==========================================================================
  -- 0.2.8 Check public.projects (all 3 deterministic project IDs, artists & titles, Null-safe)
  -- ==========================================================================
  FOR v_rec IN (
    SELECT p.id, p.studio_id, p.artist_id, p.title, exp.expected_artist_id, exp.expected_title
    FROM public.projects p
    JOIN (VALUES
      ('${DEMO_IDS.PROJECTS.P1}'::uuid, '${DEMO_IDS.ARTISTS.PRIYA}'::uuid, 'Bengaluru Twilight (EP)'),
      ('${DEMO_IDS.PROJECTS.P2}'::uuid, '${DEMO_IDS.ARTISTS.KARTHIK}'::uuid, 'Nandini River Chronicles'),
      ('${DEMO_IDS.PROJECTS.P3}'::uuid, '${DEMO_IDS.ARTISTS.RAVI}'::uuid, 'Indiranagar Cypher')
    ) AS exp(expected_id, expected_artist_id, expected_title) ON p.id = exp.expected_id
  ) LOOP
    IF v_rec.studio_id IS DISTINCT FROM '${DEMO_IDS.STUDIO}'::uuid 
       OR v_rec.artist_id IS DISTINCT FROM v_rec.expected_artist_id 
       OR v_rec.title IS DISTINCT FROM v_rec.expected_title THEN
      RAISE EXCEPTION 'COLLISION: public.projects ID % belongs to non-demo project (studio: %, artist: %, title: %)',
        v_rec.id, v_rec.studio_id, v_rec.artist_id, v_rec.title;
    END IF;
  END LOOP;

  FOR v_rec IN (
    SELECT p.id, p.title
    FROM public.projects p
    JOIN (VALUES
      ('${DEMO_IDS.PROJECTS.P1}'::uuid, 'Bengaluru Twilight (EP)'),
      ('${DEMO_IDS.PROJECTS.P2}'::uuid, 'Nandini River Chronicles'),
      ('${DEMO_IDS.PROJECTS.P3}'::uuid, 'Indiranagar Cypher')
    ) AS exp(expected_id, expected_title) ON p.title = exp.expected_title
    WHERE p.studio_id = '${DEMO_IDS.STUDIO}'::uuid AND p.id IS DISTINCT FROM exp.expected_id
  ) LOOP
    RAISE EXCEPTION 'COLLISION: public.projects title % in demo studio belongs to non-demo ID %', v_rec.title, v_rec.id;
  END LOOP;
END $$;

-- ============================================================================
-- 1. DEMO OWNER AUTHENTICATION & PROFILE
-- Authentic bcrypt hash generated via extensions.crypt('MuzicoDemo2026!', extensions.gen_salt('bf', 10))
-- ============================================================================
INSERT INTO auth.users (
  id,
  instance_id,
  email,
  encrypted_password,
  email_confirmed_at,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  role,
  aud
) VALUES (
  '${DEMO_IDS.OWNER_USER}',
  '00000000-0000-0000-0000-000000000000',
  'owner@muzico.in',
  extensions.crypt('MuzicoDemo2026!', extensions.gen_salt('bf', 10)),
  now(),
  '',
  '',
  '',
  '',
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Darshan Reddy (Muzico Owner)"}',
  now(),
  now(),
  'authenticated',
  'authenticated'
) ON CONFLICT (id) DO UPDATE SET
  email = EXCLUDED.email,
  encrypted_password = EXCLUDED.encrypted_password,
  confirmation_token = '',
  recovery_token = '',
  email_change_token_new = '',
  email_change = '',
  raw_user_meta_data = EXCLUDED.raw_user_meta_data,
  updated_at = now();

INSERT INTO public.profiles (id, full_name, created_at, updated_at)
VALUES ('${DEMO_IDS.OWNER_USER}', 'Darshan Reddy (Muzico Owner)', now(), now())
ON CONFLICT (id) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  updated_at = now();

-- ============================================================================
-- 2. DEMO STUDIO & OWNER MEMBERSHIP
-- ============================================================================
INSERT INTO public.studios (id, name, slug, created_at, updated_at)
VALUES ('${DEMO_IDS.STUDIO}', 'Muzico Studios — Demo', 'muzico-studios-demo', now(), now())
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  slug = EXCLUDED.slug,
  updated_at = now();

INSERT INTO public.studio_memberships (studio_id, user_id, role, created_at)
VALUES ('${DEMO_IDS.STUDIO}', '${DEMO_IDS.OWNER_USER}', 'owner'::public.user_role, now())
ON CONFLICT (studio_id, user_id) DO UPDATE SET
  role = 'owner'::public.user_role;

-- ============================================================================
-- 3. STUDIO ROOMS (3 Rooms with INR hourly rates)
-- ============================================================================
INSERT INTO public.rooms (id, studio_id, name, description, hourly_rate, created_at, updated_at)
VALUES 
  ('${DEMO_IDS.ROOMS.STUDIO_A}', '${DEMO_IDS.STUDIO}', 'Studio A — Main Live Room', 'Large acoustic live tracking space with Yamaha C7 grand piano and 32-channel Neve console.', 2500, now(), now()),
  ('${DEMO_IDS.ROOMS.STUDIO_B}', '${DEMO_IDS.STUDIO}', 'Studio B — Mixing & Mastering Suite', 'Calibrated Dolby Atmos 7.1.4 reference mixing suite with Genelec SAM monitors.', 1800, now(), now()),
  ('${DEMO_IDS.ROOMS.VOCAL_BOOTH}', '${DEMO_IDS.STUDIO}', 'Vocal Booth', 'Ultra-isolated dry vocal recording environment with Neumann U87 and Avalon VT-737sp.', 1200, now(), now())
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  hourly_rate = EXCLUDED.hourly_rate,
  updated_at = now();

-- ============================================================================
-- 4. ARTISTS (4 Realistic Indian Artists)
-- ============================================================================
INSERT INTO public.artists (id, studio_id, name, genre, email, phone, status, created_at, updated_at)
VALUES
  ('${DEMO_IDS.ARTISTS.PRIYA}', '${DEMO_IDS.STUDIO}', 'Priya Sharma', 'Carnatic Fusion / Indie Pop', 'priya.sharma@demo-artists.in', '+91 98450 12345', 'active', now(), now()),
  ('${DEMO_IDS.ARTISTS.KARTHIK}', '${DEMO_IDS.STUDIO}', 'Karthik Raman', 'Contemporary Classical & Film Score', 'karthik.raman@demo-artists.in', '+91 98450 67890', 'active', now(), now()),
  ('${DEMO_IDS.ARTISTS.MEERA}', '${DEMO_IDS.STUDIO}', 'Meera Nambiar', 'Synthwave / Electronic', 'meera.nambiar@demo-artists.in', '+91 98450 24680', 'active', now(), now()),
  ('${DEMO_IDS.ARTISTS.RAVI}', '${DEMO_IDS.STUDIO}', 'Ravi Teja', 'Independent Hip-Hop / Acoustic', 'ravi.teja@demo-artists.in', '+91 98450 13579', 'new', now(), now())
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  genre = EXCLUDED.genre,
  email = EXCLUDED.email,
  phone = EXCLUDED.phone,
  status = EXCLUDED.status,
  updated_at = now();

-- ============================================================================
-- 5. BOOKINGS (6 Non-overlapping Sessions with explicit IST timezone offsets)
-- B3 is scheduled tomorrow (Nov 21) as 'confirmed' (not 'in_progress')
-- ============================================================================
INSERT INTO public.bookings (id, studio_id, room_id, artist_id, start_time, end_time, status, notes, created_at, updated_at)
VALUES
  ('${DEMO_IDS.BOOKINGS.B1}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ROOMS.STUDIO_A}', '${DEMO_IDS.ARTISTS.PRIYA}', '2026-11-22T10:00:00+05:30', '2026-11-22T14:00:00+05:30', 'confirmed'::public.booking_status, 'Live ensemble rhythm tracking: acoustic guitar, mridangam, and upright bass.', now(), now()),
  ('${DEMO_IDS.BOOKINGS.B2}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ROOMS.STUDIO_A}', '${DEMO_IDS.ARTISTS.KARTHIK}', '2026-11-22T15:00:00+05:30', '2026-11-22T19:00:00+05:30', 'pending'::public.booking_status, 'Grand piano solo overdubs for upcoming Kannada drama feature score.', now(), now()),
  ('${DEMO_IDS.BOOKINGS.B3}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ROOMS.STUDIO_B}', '${DEMO_IDS.ARTISTS.MEERA}', '2026-11-21T11:00:00+05:30', '2026-11-21T15:00:00+05:30', 'confirmed'::public.booking_status, 'Atmos immersive mix session for electronic EP single.', now(), now()),
  ('${DEMO_IDS.BOOKINGS.B4}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ROOMS.STUDIO_B}', '${DEMO_IDS.ARTISTS.PRIYA}', '2026-11-19T14:00:00+05:30', '2026-11-19T18:00:00+05:30', 'completed'::public.booking_status, 'Final stereo mastering pass and DDP master image generation.', now(), now()),
  ('${DEMO_IDS.BOOKINGS.B5}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ROOMS.VOCAL_BOOTH}', '${DEMO_IDS.ARTISTS.RAVI}', '2026-11-23T09:30:00+05:30', '2026-11-23T12:30:00+05:30', 'confirmed'::public.booking_status, 'Lead vocal tracking with vintage tube microphone setup.', now(), now()),
  ('${DEMO_IDS.BOOKINGS.B6}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ROOMS.VOCAL_BOOTH}', '${DEMO_IDS.ARTISTS.MEERA}', '2026-11-20T16:00:00+05:30', '2026-11-20T18:00:00+05:30', 'cancelled'::public.booking_status, 'Artist rescheduling vocal overdubs due to seasonal cold.', now(), now())
ON CONFLICT (id) DO UPDATE SET
  room_id = EXCLUDED.room_id,
  artist_id = EXCLUDED.artist_id,
  start_time = EXCLUDED.start_time,
  end_time = EXCLUDED.end_time,
  status = EXCLUDED.status,
  notes = EXCLUDED.notes,
  updated_at = now();

-- ============================================================================
-- 6. PROJECTS (3 Projects in different stages)
-- ============================================================================
INSERT INTO public.projects (id, studio_id, artist_id, title, type, progress, tracks, deadline, status, created_at, updated_at)
VALUES
  ('${DEMO_IDS.PROJECTS.P1}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ARTISTS.PRIYA}', 'Bengaluru Twilight (EP)', 'EP (5 Tracks)', 85, 5, '2026-12-05T00:00:00+05:30', 'mastering'::public.project_status, now(), now()),
  ('${DEMO_IDS.PROJECTS.P2}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ARTISTS.KARTHIK}', 'Nandini River Chronicles', 'Original Film Score (12 Tracks)', 60, 12, '2026-12-20T00:00:00+05:30', 'mixing'::public.project_status, now(), now()),
  ('${DEMO_IDS.PROJECTS.P3}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ARTISTS.RAVI}', 'Indiranagar Cypher', 'Hip-Hop Mixtape (8 Tracks)', 25, 8, '2027-01-15T00:00:00+05:30', 'in-progress'::public.project_status, now(), now())
ON CONFLICT (id) DO UPDATE SET
  artist_id = EXCLUDED.artist_id,
  title = EXCLUDED.title,
  type = EXCLUDED.type,
  progress = EXCLUDED.progress,
  tracks = EXCLUDED.tracks,
  deadline = EXCLUDED.deadline,
  status = EXCLUDED.status,
  updated_at = now();

-- ============================================================================
-- 7. STAGE E: STAFF & CUSTOMER DEMO ACCOUNTS (Admin, Engineer, Approved/Pending/Revoked Customers)
-- ============================================================================
INSERT INTO auth.users (
  id, instance_id, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, role, aud
) VALUES
  ('${DEMO_IDS.STAGE_E.USERS.ADMIN}', '00000000-0000-0000-0000-000000000000', 'admin@muzico.in', extensions.crypt('MuzicoDemo2026!', extensions.gen_salt('bf', 10)), now(), '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Ananya Rao (Studio Admin)"}', now(), now(), 'authenticated', 'authenticated'),
  ('${DEMO_IDS.STAGE_E.USERS.ENGINEER}', '00000000-0000-0000-0000-000000000000', 'engineer@muzico.in', extensions.crypt('MuzicoDemo2026!', extensions.gen_salt('bf', 10)), now(), '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Vikram Nair (Lead Engineer)"}', now(), now(), 'authenticated', 'authenticated'),
  ('${DEMO_IDS.STAGE_E.USERS.CUSTOMER_PRIYA}', '00000000-0000-0000-0000-000000000000', 'priya.sharma@demo-artists.in', extensions.crypt('MuzicoDemo2026!', extensions.gen_salt('bf', 10)), now(), '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Priya Sharma","stage_name":"Priya Sharma"}', now(), now(), 'authenticated', 'authenticated'),
  ('${DEMO_IDS.STAGE_E.USERS.CUSTOMER_RHEA}', '00000000-0000-0000-0000-000000000000', 'rhea.kapoor@demo-artists.in', extensions.crypt('MuzicoDemo2026!', extensions.gen_salt('bf', 10)), now(), '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Rhea Kapoor","stage_name":"Rhea Kapoor"}', now(), now(), 'authenticated', 'authenticated'),
  ('${DEMO_IDS.STAGE_E.USERS.CUSTOMER_MEERA}', '00000000-0000-0000-0000-000000000000', 'meera.nambiar@demo-artists.in', extensions.crypt('MuzicoDemo2026!', extensions.gen_salt('bf', 10)), now(), '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Meera Nambiar","stage_name":"Meera Nambiar"}', now(), now(), 'authenticated', 'authenticated')
ON CONFLICT (id) DO UPDATE SET
  email = EXCLUDED.email,
  encrypted_password = EXCLUDED.encrypted_password,
  confirmation_token = '',
  recovery_token = '',
  email_change_token_new = '',
  email_change = '',
  raw_user_meta_data = EXCLUDED.raw_user_meta_data,
  updated_at = now();

INSERT INTO public.profiles (id, full_name, created_at, updated_at)
VALUES
  ('${DEMO_IDS.STAGE_E.USERS.ADMIN}', 'Ananya Rao (Studio Admin)', now(), now()),
  ('${DEMO_IDS.STAGE_E.USERS.ENGINEER}', 'Vikram Nair (Lead Engineer)', now(), now()),
  ('${DEMO_IDS.STAGE_E.USERS.CUSTOMER_PRIYA}', 'Priya Sharma', now(), now()),
  ('${DEMO_IDS.STAGE_E.USERS.CUSTOMER_RHEA}', 'Rhea Kapoor', now(), now()),
  ('${DEMO_IDS.STAGE_E.USERS.CUSTOMER_MEERA}', 'Meera Nambiar', now(), now())
ON CONFLICT (id) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  updated_at = now();

INSERT INTO public.studio_memberships (studio_id, user_id, role, created_at)
VALUES
  ('${DEMO_IDS.STUDIO}', '${DEMO_IDS.STAGE_E.USERS.ADMIN}', 'admin'::public.user_role, now()),
  ('${DEMO_IDS.STUDIO}', '${DEMO_IDS.STAGE_E.USERS.ENGINEER}', 'engineer'::public.user_role, now()),
  ('${DEMO_IDS.STUDIO}', '${DEMO_IDS.STAGE_E.USERS.CUSTOMER_PRIYA}', 'artist'::public.user_role, now())
ON CONFLICT (studio_id, user_id) DO UPDATE SET
  role = EXCLUDED.role;

-- Link Approved Customer Priya to her artist profile; keep Meera unlinked (revoked)
UPDATE public.artists
SET profile_id = '${DEMO_IDS.STAGE_E.USERS.CUSTOMER_PRIYA}',
    phone = '+919845012345',
    updated_at = now()
WHERE id = '${DEMO_IDS.ARTISTS.PRIYA}';

INSERT INTO public.studio_access_requests (id, studio_id, user_id, artist_id, requested_artist_name, genre, phone, status, reviewed_by, reviewed_at, notes)
VALUES
  ('${DEMO_IDS.STAGE_E.ACCESS_REQUESTS.PRIYA}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.STAGE_E.USERS.CUSTOMER_PRIYA}', '${DEMO_IDS.ARTISTS.PRIYA}', 'Priya Sharma', 'Carnatic Fusion / Indie Pop', '+919845012345', 'approved', '${DEMO_IDS.OWNER_USER}', now(), 'Approved demo customer account'),
  ('${DEMO_IDS.STAGE_E.ACCESS_REQUESTS.RHEA}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.STAGE_E.USERS.CUSTOMER_RHEA}', NULL, 'Rhea Kapoor', 'Acoustic Folk', '+919845099887', 'pending', NULL, NULL, 'Pending review demo customer'),
  ('${DEMO_IDS.STAGE_E.ACCESS_REQUESTS.MEERA}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.STAGE_E.USERS.CUSTOMER_MEERA}', NULL, 'Meera Nambiar', 'Synthwave / Electronic', '+919845024680', 'revoked', '${DEMO_IDS.OWNER_USER}', now(), 'Revoked demo customer account')
ON CONFLICT (id) DO UPDATE SET
  status = EXCLUDED.status,
  artist_id = EXCLUDED.artist_id,
  notes = EXCLUDED.notes,
  updated_at = now();

-- Upcoming Future Bookings for Customer Portal Demo
INSERT INTO public.bookings (id, studio_id, room_id, artist_id, start_time, end_time, status, notes, created_at, updated_at)
VALUES
  ('${DEMO_IDS.STAGE_E.UPCOMING_BOOKINGS.B7_CONFIRMED}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ROOMS.STUDIO_A}', '${DEMO_IDS.ARTISTS.PRIYA}', date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' + interval '3 days 10 hours', date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' + interval '3 days 13 hours', 'confirmed'::public.booking_status, 'Upcoming Carnatic fusion rhythm & vocal tracking session.', now(), now()),
  ('${DEMO_IDS.STAGE_E.UPCOMING_BOOKINGS.B8_PENDING}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ROOMS.VOCAL_BOOTH}', '${DEMO_IDS.ARTISTS.PRIYA}', date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' + interval '5 days 14 hours', date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' + interval '5 days 16 hours', 'pending'::public.booking_status, '[Requested by Client] Harmony overdubs & ad-libs.', now(), now())
ON CONFLICT (id) DO UPDATE SET
  start_time = EXCLUDED.start_time,
  end_time = EXCLUDED.end_time,
  status = EXCLUDED.status,
  notes = EXCLUDED.notes,
  updated_at = now();

-- Invoices (Unpaid, Partially Paid, Paid, Refunded) & Payment History
INSERT INTO public.invoices (id, studio_id, booking_id, booking_studio_id, artist_id, amount, amount_paid, status, due_date, created_at, updated_at)
VALUES
  ('${DEMO_IDS.STAGE_E.INVOICES.UNPAID}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.BOOKINGS.B1}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ARTISTS.PRIYA}', 10000, 0, 'unpaid', now() + interval '7 days', now(), now()),
  ('${DEMO_IDS.STAGE_E.INVOICES.PARTIAL}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.STAGE_E.UPCOMING_BOOKINGS.B7_CONFIRMED}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ARTISTS.PRIYA}', 7500, 3000, 'partially_paid', now() + interval '10 days', now(), now()),
  ('${DEMO_IDS.STAGE_E.INVOICES.PAID}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.BOOKINGS.B4}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ARTISTS.PRIYA}', 7200, 7200, 'paid', now() - interval '5 days', now() - interval '10 days', now()),
  ('${DEMO_IDS.STAGE_E.INVOICES.REFUNDED}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.BOOKINGS.B6}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ARTISTS.MEERA}', 2400, 2400, 'refunded', now() - interval '2 days', now() - interval '6 days', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.payments (id, studio_id, invoice_id, artist_id, amount, method, provider, reference, status, recorded_by, paid_at)
VALUES
  ('${DEMO_IDS.STAGE_E.PAYMENTS.PARTIAL_1}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.STAGE_E.INVOICES.PARTIAL}', '${DEMO_IDS.ARTISTS.PRIYA}', 3000, 'upi', 'manual', 'UTR-DEMO-3001', 'captured', '${DEMO_IDS.OWNER_USER}', now() - interval '1 day'),
  ('${DEMO_IDS.STAGE_E.PAYMENTS.PAID_1}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.STAGE_E.INVOICES.PAID}', '${DEMO_IDS.ARTISTS.PRIYA}', 7200, 'bank_transfer', 'manual', 'NEFT-DEMO-7200', 'captured', '${DEMO_IDS.OWNER_USER}', now() - interval '6 days')
ON CONFLICT (id) DO NOTHING;

-- Project Deliverables & Audio Analysis Report (backed by real local Storage objects)
INSERT INTO public.project_deliverables (id, studio_id, project_id, file_name, deliverable_type, mime_type, file_size_bytes, storage_path, status, uploaded_by)
VALUES
  ('${DEMO_IDS.STAGE_E.DELIVERABLES.MASTER}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.PROJECTS.P1}', 'Bengaluru_Twilight_Master_24bit.wav', 'Master WAV', 'audio/wav', 22094, '${DEMO_IDS.STUDIO}/${DEMO_IDS.PROJECTS.P1}/${DEMO_IDS.STAGE_E.DELIVERABLES.MASTER}-Bengaluru_Twilight_Master_24bit.wav', 'Approved', '${DEMO_IDS.STAGE_E.USERS.ENGINEER}'),
  ('${DEMO_IDS.STAGE_E.DELIVERABLES.INSTRUMENTAL}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.PROJECTS.P1}', 'Bengaluru_Twilight_Instrumental.wav', 'Instrumental', 'audio/wav', 22094, '${DEMO_IDS.STUDIO}/${DEMO_IDS.PROJECTS.P1}/${DEMO_IDS.STAGE_E.DELIVERABLES.INSTRUMENTAL}-Bengaluru_Twilight_Instrumental.wav', 'Ready', '${DEMO_IDS.STAGE_E.USERS.ENGINEER}'),
  ('${DEMO_IDS.STAGE_E.DELIVERABLES.STEMS}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.PROJECTS.P1}', 'Bengaluru_Twilight_Vocal_Stems.wav', 'Stems', 'audio/wav', 22094, '${DEMO_IDS.STUDIO}/${DEMO_IDS.PROJECTS.P1}/${DEMO_IDS.STAGE_E.DELIVERABLES.STEMS}-Bengaluru_Twilight_Vocal_Stems.wav', 'In Review', '${DEMO_IDS.STAGE_E.USERS.ENGINEER}'),
  ('${DEMO_IDS.STAGE_E.DELIVERABLES.RADIO_EDIT}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.PROJECTS.P1}', 'Bengaluru_Twilight_Radio_Edit.wav', 'Radio Edit', 'audio/wav', 22094, '${DEMO_IDS.STUDIO}/${DEMO_IDS.PROJECTS.P1}/${DEMO_IDS.STAGE_E.DELIVERABLES.RADIO_EDIT}-Bengaluru_Twilight_Radio_Edit.wav', 'Ready', '${DEMO_IDS.STAGE_E.USERS.ENGINEER}')
ON CONFLICT (id) DO UPDATE SET
  storage_path = EXCLUDED.storage_path,
  status = EXCLUDED.status,
  updated_at = now();

INSERT INTO public.audio_analyses (
  id, studio_id, project_id, file_name, file_size_bytes, mime_type,
  duration_seconds, sample_rate, channel_count, sample_count_total,
  sample_peak_dbfs, true_peak_dbfs, broadband_rms_dbfs, crest_factor_db,
  near_full_scale_count, near_full_scale_ratio, near_full_scale_detected,
  clipping_event_count, clipping_detected, diagnostics_payload,
  canonical_payload_sha256, storage_path, notes, created_by
) VALUES (
  '${DEMO_IDS.STAGE_E.AUDIO_ANALYSES.A1}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.PROJECTS.P1}',
  'Bengaluru_Twilight_Master_Take1.wav', 22094, 'audio/wav',
  0.25, 44100, 1, 11025,
  -14.75, -14.75, -17.76, 3.01,
  0, 0, false,
  0, false, '${JSON.stringify({
    durationSeconds: 0.25,
    sampleRate: 44100,
    numberOfChannels: 1,
    channelAnalyses: [
      {
        metrics: {
          samplePeakDbfs: -14.75,
          broadbandRmsDbfs: -17.76,
          crestFactorDb: 3.01,
          nearFullScaleSampleCount: 0,
          nearFullScaleRatio: 0,
          isNearFullScaleDetected: false,
          leadingSilenceSeconds: 0,
          trailingSilenceSeconds: 0,
          totalLowLevelSeconds: 0,
          hasLowLevelRegions: false,
        },
        lowLevelRegions: [],
        waveformPeaks: Array(100).fill(0.183),
      },
    ],
    combinedMetrics: {
      samplePeakDbfs: -14.75,
      broadbandRmsDbfs: -17.76,
      crestFactorDb: 3.01,
      nearFullScaleSampleCount: 0,
      nearFullScaleRatio: 0,
      isNearFullScaleDetected: false,
      leadingSilenceSeconds: 0,
      trailingSilenceSeconds: 0,
      totalLowLevelSeconds: 0,
      hasLowLevelRegions: false,
    },
    waveformPeaks: Array(100).fill(0.183),
  })}'::jsonb,
  'demo_sha256_bengaluru_twilight_master_take1',
  '${DEMO_IDS.STUDIO}/${DEMO_IDS.STAGE_E.AUDIO_ANALYSES.A1}-Bengaluru_Twilight_Master_Take1.wav',
  'Clean mastering headroom (-14.75 dBTP).',
  '${DEMO_IDS.STAGE_E.USERS.ENGINEER}'
) ON CONFLICT (id) DO NOTHING;

-- Artist Interaction Timeline Samples
INSERT INTO public.artist_interactions (id, studio_id, artist_id, interaction_type, notes, follow_up_date, created_by)
VALUES
  ('${DEMO_IDS.STAGE_E.INTERACTIONS.I1}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ARTISTS.PRIYA}', 'meeting', 'Reviewed final 5-track EP mastering sequence and Apple Digital Masters headroom targets.', (now() + interval '4 days')::date, '${DEMO_IDS.OWNER_USER}'),
  ('${DEMO_IDS.STAGE_E.INTERACTIONS.I2}', '${DEMO_IDS.STUDIO}', '${DEMO_IDS.ARTISTS.KARTHIK}', 'call', 'Confirmed acoustic grand piano tuning prior to Kannada score overdub session.', (now() + interval '2 days')::date, '${DEMO_IDS.STAGE_E.USERS.ADMIN}')
ON CONFLICT (id) DO NOTHING;

COMMIT;
`;
}

/**
 * Direct execution runner:
 * Passes the generated SQL directly to the running local container 'supabase_db_smartstudio-ai'
 * via docker exec psql with -v ON_ERROR_STOP=1, ensuring fail-fast transaction rollback.
 */
function createDemoWavBuffer() {
  const sampleRate = 44100;
  const numSamples = 11025; // 0.25s mono 16-bit PCM
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 6000);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

async function seedLocalStorageFiles() {
  const statusOut = execFileSync('npx', ['supabase', 'status', '-o', 'env'], {
    cwd: PROJECT_ROOT,
    encoding: 'utf8',
    shell: true,
  });
  const urlMatch = statusOut.match(/API_URL=["']?([^"'\r\n]+)["']?/);
  const keyMatch = statusOut.match(/SERVICE_ROLE_KEY=["']?([^"'\r\n]+)["']?/);
  const apiUrl = urlMatch?.[1] || 'http://127.0.0.1:54321';
  const serviceKey = keyMatch?.[1];
  if (!serviceKey || !apiUrl.includes('127.0.0.1')) {
    throw new Error('Local Supabase Storage URL/key check failed.');
  }

  const wavBytes = createDemoWavBuffer();
  const uploads = [
    {
      bucket: 'project-deliverables',
      objectPath: `${DEMO_IDS.STUDIO}/${DEMO_IDS.PROJECTS.P1}/${DEMO_IDS.STAGE_E.DELIVERABLES.MASTER}-Bengaluru_Twilight_Master_24bit.wav`,
    },
    {
      bucket: 'project-deliverables',
      objectPath: `${DEMO_IDS.STUDIO}/${DEMO_IDS.PROJECTS.P1}/${DEMO_IDS.STAGE_E.DELIVERABLES.INSTRUMENTAL}-Bengaluru_Twilight_Instrumental.wav`,
    },
    {
      bucket: 'project-deliverables',
      objectPath: `${DEMO_IDS.STUDIO}/${DEMO_IDS.PROJECTS.P1}/${DEMO_IDS.STAGE_E.DELIVERABLES.STEMS}-Bengaluru_Twilight_Vocal_Stems.wav`,
    },
    {
      bucket: 'project-deliverables',
      objectPath: `${DEMO_IDS.STUDIO}/${DEMO_IDS.PROJECTS.P1}/${DEMO_IDS.STAGE_E.DELIVERABLES.RADIO_EDIT}-Bengaluru_Twilight_Radio_Edit.wav`,
    },
    {
      bucket: 'audio-analyses',
      objectPath: `${DEMO_IDS.STUDIO}/${DEMO_IDS.STAGE_E.AUDIO_ANALYSES.A1}-Bengaluru_Twilight_Master_Take1.wav`,
    },
  ];

  for (const item of uploads) {
    const res = await fetch(`${apiUrl}/storage/v1/object/${item.bucket}/${item.objectPath}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        'Content-Type': 'audio/wav',
        'x-upsert': 'true',
      },
      body: wavBytes,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Storage seed upload failed for ${item.objectPath}: ${res.status} ${txt}`);
    }
  }
}

export async function executeSeed() {
  runPreflightCheck();

  const containerName = 'supabase_db_smartstudio-ai';
  const sql = generateSeedSql();

  console.log(`\x1b[34m[SEED EXEC]\x1b[0m Applying idempotent demo seed to container '${containerName}'...`);
  try {
    execFileSync('docker', [
      'exec', '-i', containerName,
      'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'
    ], {
      input: sql,
      encoding: 'utf8',
      stdio: ['pipe', 'inherit', 'inherit'],
    });
    await seedLocalStorageFiles();
    console.log('\x1b[32m[SEED SUCCESS]\x1b[0m Muzico Studios demo records & Storage audio seeded idempotently.');
  } catch (err) {
    console.error('\x1b[31m[SEED FATAL]\x1b[0m Error executing seed SQL:', err.message);
    throw err;
  }
}

export function executeReset(args = process.argv.slice(2)) {
  if (!args.includes('--confirm-local-reset')) {
    throw new Error('Refusing --reset without explicit --confirm-local-reset confirmation flag.');
  }
  runPreflightCheck();

  const containerName = 'supabase_db_smartstudio-ai';
  const resetSql = `
BEGIN;
DELETE FROM public.payments WHERE studio_id = '${DEMO_IDS.STUDIO}'::uuid;
DELETE FROM public.invoices WHERE studio_id = '${DEMO_IDS.STUDIO}'::uuid;
DELETE FROM public.project_deliverables WHERE studio_id = '${DEMO_IDS.STUDIO}'::uuid;
DELETE FROM public.audio_analyses WHERE studio_id = '${DEMO_IDS.STUDIO}'::uuid;
DELETE FROM public.artist_interactions WHERE studio_id = '${DEMO_IDS.STUDIO}'::uuid;
DELETE FROM public.studio_access_requests WHERE studio_id = '${DEMO_IDS.STUDIO}'::uuid;
DELETE FROM public.bookings WHERE studio_id = '${DEMO_IDS.STUDIO}'::uuid;
DELETE FROM public.projects WHERE studio_id = '${DEMO_IDS.STUDIO}'::uuid;
DELETE FROM public.artists WHERE studio_id = '${DEMO_IDS.STUDIO}'::uuid;
DELETE FROM public.rooms WHERE studio_id = '${DEMO_IDS.STUDIO}'::uuid;
DELETE FROM public.audit_logs WHERE studio_id = '${DEMO_IDS.STUDIO}'::uuid;
DELETE FROM public.studio_memberships WHERE studio_id = '${DEMO_IDS.STUDIO}'::uuid;
DELETE FROM public.studios WHERE id = '${DEMO_IDS.STUDIO}'::uuid;
DELETE FROM auth.users WHERE id IN (
  '${DEMO_IDS.OWNER_USER}'::uuid,
  '${DEMO_IDS.STAGE_E.USERS.ADMIN}'::uuid,
  '${DEMO_IDS.STAGE_E.USERS.ENGINEER}'::uuid,
  '${DEMO_IDS.STAGE_E.USERS.CUSTOMER_PRIYA}'::uuid,
  '${DEMO_IDS.STAGE_E.USERS.CUSTOMER_RHEA}'::uuid,
  '${DEMO_IDS.STAGE_E.USERS.CUSTOMER_MEERA}'::uuid
);
COMMIT;
`;
  execFileSync('docker', [
    'exec', '-i', containerName,
    'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'
  ], {
    input: resetSql,
    encoding: 'utf8',
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  console.log('\x1b[33m[RESET SUCCESS]\x1b[0m Local demo studio records removed safely.');
}

// When executed directly as CLI script
const isDirectCli = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectCli) {
  (async () => {
    try {
      const args = process.argv.slice(2);
      if (args.includes('--reset')) {
        executeReset(args);
      } else {
        await executeSeed();
      }
      process.exit(0);
    } catch {
      process.exit(1);
    }
  })();
}
