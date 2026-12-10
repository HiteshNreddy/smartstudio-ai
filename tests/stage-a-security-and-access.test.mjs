import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  computeCustomerAccessState,
  getPostAuthDestination,
  getStaffConsoleRedirectTarget,
  isBillingRole,
  isStaffRole,
  resolvePortalRouteContext,
} from '../src/lib/auth/workspace-routing.ts'

describe('Stage A — Workspace Routing & Customer Redirect Prevention', () => {
  test('routes unauthenticated caller cleanly to /login', () => {
    const ctx = resolvePortalRouteContext({ userId: null })
    assert.equal(ctx.kind, 'unauthenticated')
    assert.equal(getStaffConsoleRedirectTarget(ctx), '/login')
    assert.equal(getPostAuthDestination(ctx), '/login')
  })

  test('routes owner, admin, and engineer to internal staff workspace', () => {
    for (const role of ['owner', 'admin', 'engineer']) {
      const ctx = resolvePortalRouteContext({
        userId: 'user-staff-1',
        activeMembership: {
          studioId: 'studio-1',
          studioName: 'Muzico Studios',
          role,
        },
      })
      assert.equal(ctx.kind, 'staff')
      assert.equal(getStaffConsoleRedirectTarget(ctx), null)
      assert.equal(getPostAuthDestination(ctx), '/')
    }
  })

  test('routes artist membership strictly to /customer and blocks staff routes', () => {
    const ctx = resolvePortalRouteContext({
      userId: 'user-artist-member',
      activeMembership: {
        studioId: 'studio-1',
        studioName: 'Muzico Studios',
        role: 'artist',
      },
    })
    assert.equal(ctx.kind, 'customer')
    assert.equal(getStaffConsoleRedirectTarget(ctx), '/customer')
    assert.equal(getPostAuthDestination(ctx), '/customer')
  })

  test('approved customer WITHOUT studio_memberships routes to /customer, NEVER /onboarding', () => {
    const ctx = resolvePortalRouteContext({
      userId: 'user-approved-client',
      activeMembership: null,
      linkedArtist: {
        id: 'artist-1',
        studio_id: 'studio-1',
      },
    })
    assert.equal(ctx.kind, 'customer')
    assert.equal(ctx.studioId, 'studio-1')
    assert.equal(getStaffConsoleRedirectTarget(ctx), '/customer')
    assert.equal(getPostAuthDestination(ctx), '/customer')
  })

  test('pending, rejected, and revoked applicants route to /customer, NEVER /onboarding', () => {
    for (const status of ['pending', 'rejected', 'revoked']) {
      const ctx = resolvePortalRouteContext({
        userId: `user-${status}`,
        activeMembership: null,
        linkedArtist: null,
        accessRequest: {
          studio_id: 'studio-1',
          status,
        },
      })
      assert.equal(ctx.kind, 'customer')
      assert.equal(getStaffConsoleRedirectTarget(ctx), '/customer')
      assert.equal(getPostAuthDestination(ctx), '/customer')
    }
  })

  test('email-confirmed artist applicant metadata routes to /customer before RPC row exists', () => {
    const ctx = resolvePortalRouteContext({
      userId: 'user-fresh-email-confirm',
      userMetadata: { applicant_role: 'artist', full_name: 'Rohan Mehra' },
      activeMembership: null,
      linkedArtist: null,
      accessRequest: null,
    })
    assert.equal(ctx.kind, 'customer')
    assert.equal(getStaffConsoleRedirectTarget(ctx), '/customer')
    assert.equal(getPostAuthDestination(ctx), '/customer')
  })

  test('only brand-new studio founders reach /onboarding', () => {
    const ctx = resolvePortalRouteContext({
      userId: 'user-founder',
      userMetadata: { full_name: 'Hitesh' },
      activeMembership: null,
      linkedArtist: null,
      accessRequest: null,
    })
    assert.equal(ctx.kind, 'needs_onboarding')
    assert.equal(getStaffConsoleRedirectTarget(ctx), '/onboarding')
    assert.equal(getPostAuthDestination(ctx), '/onboarding')
  })
})

describe('Stage A — Customer Portal Revocation & Access State Machine', () => {
  test('linked artist and staff have approved portal access', () => {
    assert.deepEqual(
      computeCustomerAccessState({
        artistRecord: { id: 'artist-1' },
        accessRequest: { status: 'approved' },
        isStaff: false,
      }),
      { accessState: 'approved', canAccessPortalData: true }
    )

    assert.deepEqual(
      computeCustomerAccessState({
        artistRecord: null,
        accessRequest: null,
        isStaff: true,
      }),
      { accessState: 'approved', canAccessPortalData: true }
    )
  })

  test('pending and rejected states deny portal data access', () => {
    assert.deepEqual(
      computeCustomerAccessState({
        artistRecord: null,
        accessRequest: { status: 'pending' },
        isStaff: false,
      }),
      { accessState: 'pending', canAccessPortalData: false }
    )

    assert.deepEqual(
      computeCustomerAccessState({
        artistRecord: null,
        accessRequest: { status: 'rejected' },
        isStaff: false,
      }),
      { accessState: 'rejected', canAccessPortalData: false }
    )
  })

  test('revoked customer OR unlinked artist with stale approved request is denied as revoked', () => {
    assert.deepEqual(
      computeCustomerAccessState({
        artistRecord: null,
        accessRequest: { status: 'revoked' },
        isStaff: false,
      }),
      { accessState: 'revoked', canAccessPortalData: false }
    )

    // Regression guard: unlinking artists.profile_id must immediately revoke portal access
    // even if a stale request row still reads 'approved'.
    assert.deepEqual(
      computeCustomerAccessState({
        artistRecord: null,
        accessRequest: { status: 'approved' },
        isStaff: false,
      }),
      { accessState: 'revoked', canAccessPortalData: false }
    )
  })
})

describe('Stage A — Role Scopes & Internal Route Enforcement', () => {
  test('role predicates separate billing, staff, and external roles cleanly', () => {
    assert.equal(isStaffRole('owner'), true)
    assert.equal(isStaffRole('admin'), true)
    assert.equal(isStaffRole('engineer'), true)
    assert.equal(isStaffRole('artist'), false)
    assert.equal(isStaffRole(null), false)

    assert.equal(isBillingRole('owner'), true)
    assert.equal(isBillingRole('admin'), true)
    assert.equal(isBillingRole('engineer'), false)
    assert.equal(isBillingRole('artist'), false)
  })

  test('every internal console page enforces server-side requireStaffWorkspace guard', () => {
    const protectedPages = [
      'src/app/page.tsx',
      'src/app/bookings/page.tsx',
      'src/app/rooms/page.tsx',
      'src/app/artists/page.tsx',
      'src/app/projects/page.tsx',
      'src/app/invoices/page.tsx',
      'src/app/audio-analysis/page.tsx',
      'src/app/analytics/page.tsx',
      'src/app/settings/page.tsx',
    ]

    for (const relPath of protectedPages) {
      const content = fs.readFileSync(path.resolve(relPath), 'utf8')
      assert.match(
        content,
        /requireStaffWorkspace/,
        `${relPath} must call requireStaffWorkspace() to block direct customer/unauthenticated access`
      )
    }
  })

  test('onboarding page & createStudioAction reject customer accounts', () => {
    const onboardingPage = fs.readFileSync(path.resolve('src/app/onboarding/page.tsx'), 'utf8')
    const onboardingAction = fs.readFileSync(path.resolve('src/app/onboarding/actions.ts'), 'utf8')

    assert.match(onboardingPage, /resolveUserWorkspaceContext/)
    assert.match(onboardingPage, /redirect\('\/customer'\)/)
    assert.match(onboardingAction, /resolveUserWorkspaceContext/)
    assert.match(onboardingAction, /context\.kind === 'customer'/)
  })

  test('audio-analysis server actions enforce active studio membership and staff role', () => {
    const audioActions = fs.readFileSync(path.resolve('src/app/audio-analysis/actions.ts'), 'utf8')
    const assertMatches = audioActions.match(/assertStudioRole\(/g) || []
    assert.equal(
      assertMatches.length >= 3,
      true,
      'saveAudioAnalysisAction, deleteAudioAnalysisAction, and listStudioAudioAnalysesAction must all assert staff role'
    )
  })

  test('Stage A SQL migration defines non-privileged intake RPC and atomic link-conflict guard', () => {
    const sql = fs.readFileSync(
      path.resolve('supabase/migrations/20261209120000_stage_a_customer_access_security.sql'),
      'utf8'
    )

    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.register_customer_access_request/)
    assert.match(sql, /SECURITY DEFINER SET search_path = public/)
    assert.match(sql, /IF v_existing_status = 'pending' THEN/)
    assert.match(sql, /v_target_artist\.profile_id IS NOT NULL AND v_target_artist\.profile_id != v_request\.user_id/)
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.register_customer_access_request.*TO authenticated/)
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.register_customer_access_request.*FROM PUBLIC, anon/)
    assert.match(sql, /DROP POLICY IF EXISTS "Users can view studio analyses with role scoping" ON public\.audio_analyses/)
    assert.match(sql, /a\.profile_id = auth\.uid\(\)/)
  })
})
