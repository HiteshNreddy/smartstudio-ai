import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { executeReset } from '../scripts/seed-demo-data.mjs'

describe('Stage E — Dedicated Customer Application & Navigation', () => {
  test('all 7 dedicated customer routes exist under src/app/customer', () => {
    const routes = [
      'src/app/customer/layout.tsx',
      'src/app/customer/page.tsx',
      'src/app/customer/bookings/page.tsx',
      'src/app/customer/projects/page.tsx',
      'src/app/customer/music/page.tsx',
      'src/app/customer/billing/page.tsx',
      'src/app/customer/notifications/page.tsx',
      'src/app/customer/account/page.tsx',
    ]
    for (const rel of routes) {
      assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `Missing ${rel}`)
    }
  })

  test('LayoutShell excludes /customer/* from internal staff sidebar', () => {
    const shell = fs.readFileSync(path.join(process.cwd(), 'src/components/layout-shell.tsx'), 'utf8')
    assert.ok(shell.includes("pathname?.startsWith('/customer')"))
  })

  test('CustomerShell gates non-approved accounts from portal data and exposes all 7 nav items', () => {
    const shell = fs.readFileSync(
      path.join(process.cwd(), 'src/components/customer/customer-shell.tsx'),
      'utf8'
    )
    for (const href of [
      '/customer',
      '/customer/bookings',
      '/customer/projects',
      '/customer/music',
      '/customer/billing',
      '/customer/notifications',
      '/customer/account',
    ]) {
      assert.ok(shell.includes(`'${href}'`), `Missing nav link ${href}`)
    }
    assert.ok(shell.includes("accessState !== 'approved'"))
  })

  test('rescheduleCustomerBookingAction reuses validateBookingWindow and 23P01 handling', () => {
    const actions = fs.readFileSync(
      path.join(process.cwd(), 'src/app/customer/actions.ts'),
      'utf8'
    )
    assert.ok(actions.includes('export async function rescheduleCustomerBookingAction'))
    assert.ok(actions.includes('validateBookingWindow('))
    assert.ok(actions.includes("updErr.code === '23P01'"))
  })
})

describe('Stage E — Local Demo Seed Safety & config.toml Fix', () => {
  test('supabase/config.toml disables broken ./seed.sql auto-seed', () => {
    const toml = fs.readFileSync(path.join(process.cwd(), 'supabase/config.toml'), 'utf8')
    assert.ok(!toml.includes('sql_paths = ["./seed.sql"]'))
    assert.ok(toml.includes('sql_paths = []'))
  })

  test('executeReset refuses to run without explicit --confirm-local-reset', () => {
    assert.throws(() => executeReset(['--reset']), /--confirm-local-reset/)
  })
})
