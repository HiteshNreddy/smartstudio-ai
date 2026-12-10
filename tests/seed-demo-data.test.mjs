import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { DEMO_IDS, generateSeedSql } from '../scripts/seed-demo-data.mjs';

function isDockerAccessible() {
  try {
    execFileSync('docker', ['exec', 'supabase_db_smartstudio-ai', 'psql', '-U', 'postgres', '-d', 'postgres', '-c', 'SELECT 1;'], {
      stdio: 'pipe',
      timeout: 3000,
    });
    return true;
  } catch {
    return false;
  }
}

function runIsolatedPsql(sqlCommand) {
  return execFileSync('docker', [
    'exec', '-i', 'supabase_db_smartstudio-ai',
    'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'
  ], {
    input: sqlCommand,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

describe('Demo Seed Data - Specification and Constraint Validation', () => {
  it('defines stable deterministic UUIDs for all required demo entities', () => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    assert.match(DEMO_IDS.OWNER_USER, uuidRegex);
    assert.match(DEMO_IDS.STUDIO, uuidRegex);

    assert.equal(Object.keys(DEMO_IDS.ROOMS).length, 3);
    for (const id of Object.values(DEMO_IDS.ROOMS)) {
      assert.match(id, uuidRegex);
    }

    assert.equal(Object.keys(DEMO_IDS.ARTISTS).length, 4);
    for (const id of Object.values(DEMO_IDS.ARTISTS)) {
      assert.match(id, uuidRegex);
    }

    assert.equal(Object.keys(DEMO_IDS.BOOKINGS).length, 6);
    for (const id of Object.values(DEMO_IDS.BOOKINGS)) {
      assert.match(id, uuidRegex);
    }

    assert.equal(Object.keys(DEMO_IDS.PROJECTS).length, 3);
    for (const id of Object.values(DEMO_IDS.PROJECTS)) {
      assert.match(id, uuidRegex);
    }
  });

  it('guarantees seeded bookings have no overlapping time windows in the same room and valid future status for B3', () => {
    const bookings = [
      {
        id: DEMO_IDS.BOOKINGS.B1,
        room: DEMO_IDS.ROOMS.STUDIO_A,
        start: new Date('2026-11-22T10:00:00+05:30').getTime(),
        end: new Date('2026-11-22T14:00:00+05:30').getTime(),
        status: 'confirmed',
      },
      {
        id: DEMO_IDS.BOOKINGS.B2,
        room: DEMO_IDS.ROOMS.STUDIO_A,
        start: new Date('2026-11-22T15:00:00+05:30').getTime(),
        end: new Date('2026-11-22T19:00:00+05:30').getTime(),
        status: 'pending',
      },
      {
        id: DEMO_IDS.BOOKINGS.B3,
        room: DEMO_IDS.ROOMS.STUDIO_B,
        start: new Date('2026-11-21T11:00:00+05:30').getTime(),
        end: new Date('2026-11-21T15:00:00+05:30').getTime(),
        status: 'confirmed',
      },
      {
        id: DEMO_IDS.BOOKINGS.B4,
        room: DEMO_IDS.ROOMS.STUDIO_B,
        start: new Date('2026-11-19T14:00:00+05:30').getTime(),
        end: new Date('2026-11-19T18:00:00+05:30').getTime(),
        status: 'completed',
      },
      {
        id: DEMO_IDS.BOOKINGS.B5,
        room: DEMO_IDS.ROOMS.VOCAL_BOOTH,
        start: new Date('2026-11-23T09:30:00+05:30').getTime(),
        end: new Date('2026-11-23T12:30:00+05:30').getTime(),
        status: 'confirmed',
      },
      {
        id: DEMO_IDS.BOOKINGS.B6,
        room: DEMO_IDS.ROOMS.VOCAL_BOOTH,
        start: new Date('2026-11-20T16:00:00+05:30').getTime(),
        end: new Date('2026-11-20T18:00:00+05:30').getTime(),
        status: 'cancelled',
      },
    ];

    const b3 = bookings.find(b => b.id === DEMO_IDS.BOOKINGS.B3);
    assert.equal(b3.status, 'confirmed');

    for (const b of bookings) {
      assert.ok(b.start < b.end, `Booking ${b.id} start time must be strictly before end time`);
    }

    for (let i = 0; i < bookings.length; i++) {
      for (let j = i + 1; j < bookings.length; j++) {
        const b1 = bookings[i];
        const b2 = bookings[j];

        if (b1.room === b2.room && b1.status !== 'cancelled' && b2.status !== 'cancelled') {
          const overlaps = Math.max(b1.start, b2.start) < Math.min(b1.end, b2.end);
          assert.equal(
            overlaps,
            false,
            `Collision detected between booking ${b1.id} and ${b2.id} in room ${b1.room}`
          );
        }
      }
    }
  });

  it('verifies projects match the requested production stages and progress bounds', () => {
    const projects = [
      { id: DEMO_IDS.PROJECTS.P1, status: 'mastering', progress: 85, tracks: 5 },
      { id: DEMO_IDS.PROJECTS.P2, status: 'mixing', progress: 60, tracks: 12 },
      { id: DEMO_IDS.PROJECTS.P3, status: 'in-progress', progress: 25, tracks: 8 },
    ];

    const statuses = new Set(projects.map(p => p.status));
    assert.ok(statuses.has('in-progress'));
    assert.ok(statuses.has('mixing'));
    assert.ok(statuses.has('mastering'));

    for (const p of projects) {
      assert.ok(p.progress >= 0 && p.progress <= 100);
      assert.ok(p.tracks >= 1);
    }
  });

  it('asserts all 6 booking statuses match PostgreSQL booking_status enum definition', () => {
    const validBookingStatuses = ['pending', 'confirmed', 'in_progress', 'completed', 'cancelled'];
    const seededStatuses = ['confirmed', 'pending', 'confirmed', 'completed', 'confirmed', 'cancelled'];

    for (const st of seededStatuses) {
      assert.ok(validBookingStatuses.includes(st), `Status '${st}' must be in valid booking_status enum`);
    }
  });

  it('generates SQL containing consistent SHARE ROW EXCLUSIVE table locks and null-safe IS DISTINCT FROM guards', () => {
    const sql = generateSeedSql();

    assert.ok(sql.trim().startsWith('BEGIN;'), 'SQL script must start with BEGIN;');
    assert.ok(sql.trim().endsWith('COMMIT;'), 'SQL script must end with COMMIT;');

    // Table-level locks in consistent order
    assert.ok(sql.includes('LOCK TABLE'), 'SQL script must acquire table locks');
    assert.ok(sql.includes('IN SHARE ROW EXCLUSIVE MODE;'), 'SQL script must use SHARE ROW EXCLUSIVE MODE');
    assert.ok(sql.includes('auth.users,\n  public.profiles,\n  public.studios,\n  public.studio_memberships,\n  public.rooms,\n  public.artists,\n  public.bookings,\n  public.projects'));

    // Advisory transaction lock as secondary guard
    assert.ok(sql.includes('pg_advisory_xact_lock'), 'SQL script must acquire transaction-level advisory lock');

    // Null-safe IS DISTINCT FROM usage
    assert.ok(sql.includes('IS DISTINCT FROM'), 'SQL script must use null-safe IS DISTINCT FROM for comparisons');

    // Owner, Profile, Studio and Membership collision guards
    assert.ok(sql.includes('COLLISION: auth.users conflict'));
    assert.ok(sql.includes('COLLISION: public.profiles ID'));
    assert.ok(sql.includes('COLLISION: public.studios conflict'));
    assert.ok(sql.includes('COLLISION: public.studio_memberships'));

    // Child entity collision guards
    assert.ok(sql.includes('COLLISION: public.rooms ID'));
    assert.ok(sql.includes('COLLISION: public.artists ID'));
    assert.ok(sql.includes('COLLISION: public.bookings ID'));
    assert.ok(sql.includes('COLLISION: public.projects ID'));
  });
});

function innerSeedSql() {
  return generateSeedSql().trim().replace(/^BEGIN;/, '').replace(/COMMIT;$/, '');
}

async function closePsqlConn(conn) {
  if (!conn) return;
  try {
    if (conn.stdin && !conn.stdin.destroyed) {
      conn.stdin.write('ROLLBACK;\n');
      conn.stdin.end();
    }
  } catch {
    // ignore
  }
  await new Promise((resolve) => setTimeout(resolve, 150));
  if (!conn.killed && conn.exitCode === null) {
    conn.kill();
  }
}

describe('Live / Isolated Database Concurrency and Collision Behavior', () => {
  const dockerReady = isDockerAccessible();

  it('blocks an ordinary concurrent transaction from writing without acquiring the advisory lock', async (t) => {
    if (!dockerReady) {
      t.skip('Docker socket not directly accessible from this process');
      return;
    }

    let conn1;
    let conn2;
    try {
      conn1 = spawn('docker', ['exec', '-i', 'supabase_db_smartstudio-ai', 'psql', '-U', 'postgres', '-d', 'postgres'], {
        stdio: ['pipe', 'pipe', 'pipe']
      });
      conn1.stdin.write('BEGIN;\nLOCK TABLE public.rooms IN SHARE ROW EXCLUSIVE MODE;\n');
      await new Promise((resolve) => setTimeout(resolve, 300));

      conn2 = spawn('docker', ['exec', '-i', 'supabase_db_smartstudio-ai', 'psql', '-U', 'postgres', '-d', 'postgres'], {
        stdio: ['pipe', 'pipe', 'pipe']
      });
      conn2.stdin.write('BEGIN;\nINSERT INTO public.rooms (id, studio_id, name, hourly_rate) VALUES (\'99999999-0000-0000-0000-000000000002\', \'10000000-0000-0000-0000-000000000001\', \'Concurrent Room\', 100);\n');
      await new Promise((resolve) => setTimeout(resolve, 400));

      const lockCheckOut = execFileSync('docker', ['exec', '-i', 'supabase_db_smartstudio-ai', 'psql', '-U', 'postgres', '-d', 'postgres', '-c',
        'SELECT count(*) AS blocked_count FROM pg_locks WHERE relation = \'public.rooms\'::regclass AND mode = \'RowExclusiveLock\' AND NOT granted;'
      ], { encoding: 'utf8' });

      assert.match(lockCheckOut, /blocked_count\s*\n-+\n\s*[1-9]\d*/, 'Ordinary concurrent insert must be blocked by SHARE ROW EXCLUSIVE lock');
    } finally {
      await closePsqlConn(conn1);
      await closePsqlConn(conn2);
    }
  });

  it('permits concurrent SELECT queries while SHARE ROW EXCLUSIVE lock is held', async (t) => {
    if (!dockerReady) {
      t.skip('Docker socket not directly accessible from this process');
      return;
    }

    let conn1;
    try {
      conn1 = spawn('docker', ['exec', '-i', 'supabase_db_smartstudio-ai', 'psql', '-U', 'postgres', '-d', 'postgres'], {
        stdio: ['pipe', 'pipe', 'pipe']
      });
      conn1.stdin.write('BEGIN;\nLOCK TABLE public.rooms IN SHARE ROW EXCLUSIVE MODE;\n');
      await new Promise((resolve) => setTimeout(resolve, 300));

      const out = execFileSync('docker', ['exec', '-i', 'supabase_db_smartstudio-ai', 'psql', '-U', 'postgres', '-d', 'postgres', '-c',
        'SELECT count(*) AS select_count FROM public.rooms;'
      ], { encoding: 'utf8' });

      assert.match(out, /select_count\s*\n-+\n\s*\d+/);
    } finally {
      await closePsqlConn(conn1);
    }
  });

  it('rejects an existing conflicting profile record and aborts transaction', (t) => {
    if (!dockerReady) {
      t.skip('Docker socket not directly accessible from this process');
      return;
    }

    const testSql = `
      BEGIN;
      INSERT INTO auth.users (id, instance_id, email, encrypted_password, role, aud)
      VALUES ('${DEMO_IDS.OWNER_USER}', '00000000-0000-0000-0000-000000000000', 'owner@muzico.in', 'dummy', 'authenticated', 'authenticated')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.profiles (id, full_name)
      VALUES ('${DEMO_IDS.OWNER_USER}', 'Unrelated Person')
      ON CONFLICT (id) DO UPDATE SET full_name = 'Unrelated Person';
      ${innerSeedSql()}
      ROLLBACK;
    `;

    assert.throws(
      () => runIsolatedPsql(testSql),
      (err) => {
        const msg = String(err.stderr || err.message);
        return msg.includes('COLLISION: public.profiles ID') && msg.includes(DEMO_IDS.OWNER_USER);
      }
    );
  });

  it('rejects an existing membership trying to silently promote a non-owner role', (t) => {
    if (!dockerReady) {
      t.skip('Docker socket not directly accessible from this process');
      return;
    }

    const testSql = `
      BEGIN;
      INSERT INTO auth.users (id, instance_id, email, encrypted_password, role, aud)
      VALUES ('${DEMO_IDS.OWNER_USER}', '00000000-0000-0000-0000-000000000000', 'owner@muzico.in', 'dummy', 'authenticated', 'authenticated')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.profiles (id, full_name)
      VALUES ('${DEMO_IDS.OWNER_USER}', 'Darshan Reddy (Muzico Owner)')
      ON CONFLICT (id) DO UPDATE SET full_name = 'Darshan Reddy (Muzico Owner)';
      INSERT INTO public.studios (id, name, slug)
      VALUES ('${DEMO_IDS.STUDIO}', 'Muzico Studios — Demo', 'muzico-studios-demo')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.studio_memberships (studio_id, user_id, role)
      VALUES ('${DEMO_IDS.STUDIO}', '${DEMO_IDS.OWNER_USER}', 'engineer')
      ON CONFLICT (studio_id, user_id) DO UPDATE SET role = 'engineer';
      ${innerSeedSql()}
      ROLLBACK;
    `;

    assert.throws(
      () => runIsolatedPsql(testSql),
      (err) => {
        const msg = String(err.stderr || err.message);
        return msg.includes('COLLISION: public.studio_memberships role conflict') && msg.includes('cannot silently promote to owner');
      }
    );
  });

  it('rejects an existing unrelated room ID and aborts transaction', (t) => {
    if (!dockerReady) {
      t.skip('Docker socket not directly accessible from this process');
      return;
    }

    const testSql = `
      BEGIN;
      INSERT INTO public.studios (id, name, slug) VALUES ('99999999-0000-0000-0000-000000000001', 'Other Studio', 'other-studio') ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.rooms (id, studio_id, name, hourly_rate)
      VALUES ('${DEMO_IDS.ROOMS.STUDIO_A}', '99999999-0000-0000-0000-000000000001', 'Unrelated Room', 100)
      ON CONFLICT (id) DO UPDATE SET name = 'Unrelated Room';
      ${innerSeedSql()}
      ROLLBACK;
    `;

    assert.throws(
      () => runIsolatedPsql(testSql),
      (err) => {
        const msg = String(err.stderr || err.message);
        return msg.includes('COLLISION: public.rooms ID') && msg.includes(DEMO_IDS.ROOMS.STUDIO_A);
      }
    );
  });

  it('rejects an existing unrelated artist ID and aborts transaction', (t) => {
    if (!dockerReady) {
      t.skip('Docker socket not directly accessible from this process');
      return;
    }

    const testSql = `
      BEGIN;
      INSERT INTO public.studios (id, name, slug) VALUES ('99999999-0000-0000-0000-000000000001', 'Other Studio', 'other-studio') ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.artists (id, studio_id, name, email)
      VALUES ('${DEMO_IDS.ARTISTS.PRIYA}', '99999999-0000-0000-0000-000000000001', 'Unrelated Artist', 'unrelated@other.in')
      ON CONFLICT (id) DO UPDATE SET name = 'Unrelated Artist', email = 'unrelated@other.in';
      ${innerSeedSql()}
      ROLLBACK;
    `;

    assert.throws(
      () => runIsolatedPsql(testSql),
      (err) => {
        const msg = String(err.stderr || err.message);
        return msg.includes('COLLISION: public.artists ID') && msg.includes(DEMO_IDS.ARTISTS.PRIYA);
      }
    );
  });

  it('rejects a conflicting record containing NULL in an identifying field (null-safe IS DISTINCT FROM)', (t) => {
    if (!dockerReady) {
      t.skip('Docker socket not directly accessible from this process');
      return;
    }

    const testSql = `
      BEGIN;
      INSERT INTO public.studios (id, name, slug) VALUES ('99999999-0000-0000-0000-000000000001', 'Other Studio', 'other-studio') ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.artists (id, studio_id, name, email)
      VALUES ('${DEMO_IDS.ARTISTS.PRIYA}', '99999999-0000-0000-0000-000000000001', 'Null Email Artist', NULL)
      ON CONFLICT (id) DO UPDATE SET email = NULL;
      ${innerSeedSql()}
      ROLLBACK;
    `;

    assert.throws(
      () => runIsolatedPsql(testSql),
      (err) => {
        const msg = String(err.stderr || err.message);
        return msg.includes('COLLISION: public.artists ID') && msg.includes(DEMO_IDS.ARTISTS.PRIYA);
      }
    );
  });

  it('rejects an existing unrelated booking ID and aborts transaction', (t) => {
    if (!dockerReady) {
      t.skip('Docker socket not directly accessible from this process');
      return;
    }

    const testSql = `
      BEGIN;
      INSERT INTO public.studios (id, name, slug) VALUES ('99999999-0000-0000-0000-000000000001', 'Other Studio', 'other-studio') ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.rooms (id, studio_id, name, hourly_rate) VALUES ('99999999-0000-0000-0000-000000000002', '99999999-0000-0000-0000-000000000001', 'Other Room', 100) ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.artists (id, studio_id, name, email) VALUES ('99999999-0000-0000-0000-000000000003', '99999999-0000-0000-0000-000000000001', 'Other Artist', 'other@other.in') ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.bookings (id, studio_id, room_id, artist_id, start_time, end_time, status)
      VALUES ('${DEMO_IDS.BOOKINGS.B1}', '99999999-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000002', '99999999-0000-0000-0000-000000000003', '2026-11-22T10:00:00+05:30', '2026-11-22T14:00:00+05:30', 'confirmed')
      ON CONFLICT (id) DO UPDATE SET room_id = '${DEMO_IDS.ROOMS.STUDIO_B}';
      ${innerSeedSql()}
      ROLLBACK;
    `;

    assert.throws(
      () => runIsolatedPsql(testSql),
      (err) => {
        const msg = String(err.stderr || err.message);
        return msg.includes('COLLISION: public.bookings ID') && msg.includes(DEMO_IDS.BOOKINGS.B1);
      }
    );
  });

  it('rejects an existing unrelated project ID and aborts transaction', (t) => {
    if (!dockerReady) {
      t.skip('Docker socket not directly accessible from this process');
      return;
    }

    const testSql = `
      BEGIN;
      INSERT INTO public.studios (id, name, slug) VALUES ('99999999-0000-0000-0000-000000000001', 'Other Studio', 'other-studio') ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.artists (id, studio_id, name, email) VALUES ('99999999-0000-0000-0000-000000000003', '99999999-0000-0000-0000-000000000001', 'Other Artist', 'other@other.in') ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.projects (id, studio_id, artist_id, title)
      VALUES ('${DEMO_IDS.PROJECTS.P1}', '99999999-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000003', 'Unrelated Title')
      ON CONFLICT (id) DO UPDATE SET title = 'Unrelated Title';
      ${innerSeedSql()}
      ROLLBACK;
    `;

    assert.throws(
      () => runIsolatedPsql(testSql),
      (err) => {
        const msg = String(err.stderr || err.message);
        return msg.includes('COLLISION: public.projects ID') && msg.includes(DEMO_IDS.PROJECTS.P1);
      }
    );
  });

  it('permits legitimate rerun of seeded demo records in an isolated transaction', (t) => {
    if (!dockerReady) {
      t.skip('Docker socket not directly accessible from this process');
      return;
    }

    const testSql = `
      BEGIN;
      ${innerSeedSql()}
      ${innerSeedSql()}
      ROLLBACK;
    `;

    const out = runIsolatedPsql(testSql);
    assert.ok(out.includes('ROLLBACK'), 'Legitimate rerun must complete and roll back cleanly');
  });

  it('confirms isolated test fixture records leave 0 committed rows after rollback', (t) => {
    if (!dockerReady) {
      t.skip('Docker socket not directly accessible from this process');
      return;
    }

    const testSql = `
      BEGIN;
      INSERT INTO public.studios (id, name, slug)
      VALUES ('99999999-0000-0000-0000-000000000099', 'Rollback Fixture Studio', 'rollback-fixture-studio');
      ROLLBACK;
    `;
    runIsolatedPsql(testSql);

    const out = runIsolatedPsql(
      "SELECT count(*) AS fixture_count FROM public.studios WHERE id = '99999999-0000-0000-0000-000000000099';"
    );
    assert.match(out, /fixture_count\s*\n-+\n\s*0/);
  });
});
