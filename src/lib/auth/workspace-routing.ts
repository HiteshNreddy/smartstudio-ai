import type { AccessRequestStatus, UserRole } from '@/lib/supabase/database.types'

export type CustomerAccessState = 'approved' | 'pending' | 'rejected' | 'revoked' | 'none'

export type PortalRouteContext =
  | { kind: 'unauthenticated' }
  | { kind: 'staff'; studioId: string; studioName: string; role: 'owner' | 'admin' | 'engineer' }
  | { kind: 'customer'; studioId: string | null }
  | { kind: 'needs_onboarding' }

export interface WorkspaceRoutingInput {
  userId: string | null | undefined
  userMetadata?: Record<string, unknown> | null
  activeMembership?: {
    studioId: string
    studioName: string
    role: UserRole
  } | null
  linkedArtist?: {
    id: string
    studio_id: string
  } | null
  accessRequest?: {
    studio_id: string
    status: AccessRequestStatus | string
  } | null
}

const STAFF_ROLE_LIST: readonly UserRole[] = ['owner', 'admin', 'engineer']
const BILLING_ROLE_LIST: readonly UserRole[] = ['owner', 'admin']

export function isStaffRole(role: UserRole | null | undefined): role is 'owner' | 'admin' | 'engineer' {
  return !!role && STAFF_ROLE_LIST.includes(role)
}

export function isBillingRole(role: UserRole | null | undefined): role is 'owner' | 'admin' {
  return !!role && BILLING_ROLE_LIST.includes(role)
}

/**
 * Resolves where an authenticated or unauthenticated user belongs inside SmartStudio AI.
 *
 * Security invariants:
 * - Users with an explicit `'artist'` membership belong exclusively to `/customer`.
 * - Users without `studio_memberships` who have a linked `artists` record, a `studio_access_requests`
 *   record (pending/approved/rejected/revoked), or signup metadata `applicant_role === 'artist'`
 *   are routed strictly to `/customer` — never to staff `/onboarding`.
 * - Only studio founders with no memberships and no customer/applicant identity reach `/onboarding`.
 */
export function resolvePortalRouteContext(input: WorkspaceRoutingInput): PortalRouteContext {
  if (!input.userId) {
    return { kind: 'unauthenticated' }
  }

  if (input.activeMembership) {
    if (isStaffRole(input.activeMembership.role)) {
      return {
        kind: 'staff',
        studioId: input.activeMembership.studioId,
        studioName: input.activeMembership.studioName,
        role: input.activeMembership.role,
      }
    }

    return {
      kind: 'customer',
      studioId: input.activeMembership.studioId,
    }
  }

  if (input.linkedArtist) {
    return {
      kind: 'customer',
      studioId: input.linkedArtist.studio_id,
    }
  }

  if (input.accessRequest) {
    return {
      kind: 'customer',
      studioId: input.accessRequest.studio_id,
    }
  }

  if (input.userMetadata?.applicant_role === 'artist') {
    return {
      kind: 'customer',
      studioId: null,
    }
  }

  return { kind: 'needs_onboarding' }
}

/**
 * Computes the access gate state rendered inside the Customer Portal.
 * Never returns `approved` unless either a linked artist record exists (`artists.profile_id`)
 * or the user is an authorized staff member inspecting the portal.
 */
export function computeCustomerAccessState(params: {
  artistRecord: { id: string } | null | undefined
  accessRequest: { status: string } | null | undefined
  isStaff: boolean
}): { accessState: CustomerAccessState; canAccessPortalData: boolean } {
  if (params.artistRecord || params.isStaff) {
    return { accessState: 'approved', canAccessPortalData: true }
  }

  const reqStatus = params.accessRequest?.status
  if (reqStatus === 'pending') {
    return { accessState: 'pending', canAccessPortalData: false }
  }
  if (reqStatus === 'rejected') {
    return { accessState: 'rejected', canAccessPortalData: false }
  }
  if (reqStatus === 'revoked' || reqStatus === 'approved') {
    // If accessRequest says 'approved' while artistRecord is null, profile access was unlinked/revoked.
    return { accessState: 'revoked', canAccessPortalData: false }
  }

  return { accessState: 'none', canAccessPortalData: false }
}

/**
 * Returns the redirect target when guarding an internal studio console page,
 * or `null` when the caller is authorized staff.
 */
export function getStaffConsoleRedirectTarget(
  context: PortalRouteContext
): '/login' | '/customer' | '/onboarding' | null {
  if (context.kind === 'unauthenticated') return '/login'
  if (context.kind === 'customer') return '/customer'
  if (context.kind === 'needs_onboarding') return '/onboarding'
  return null
}

/**
 * Returns the post-authentication destination immediately after sign-in or callback exchange.
 */
export function getPostAuthDestination(context: PortalRouteContext): '/' | '/login' | '/customer' | '/onboarding' {
  if (context.kind === 'unauthenticated') return '/login'
  if (context.kind === 'customer') return '/customer'
  if (context.kind === 'needs_onboarding') return '/onboarding'
  return '/'
}
