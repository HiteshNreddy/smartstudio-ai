import type { SupabaseClient } from '@supabase/supabase-js'
import {
  computeCustomerAccessState,
  isStaffRole,
  type CustomerAccessState,
} from '../auth/workspace-routing.ts'
import type { Database } from '../supabase/database.types.ts'

type ArtistRow = Database['public']['Tables']['artists']['Row']
type AccessRequestRow = Database['public']['Tables']['studio_access_requests']['Row']

export interface ResolvedCustomerIdentity {
  isStaff: boolean
  studioId: string | null
  artist: ArtistRow | null
  accessRequest: AccessRequestRow | null
  accessState: CustomerAccessState
  canAccessPortalData: boolean
  canSubmitCustomerBooking: boolean
  bookingRestrictionReason?: string
}

/**
 * Single authoritative identity & access resolver shared by the Customer Portal
 * and customer booking Server Actions. Never auto-approves or auto-links accounts.
 */
export async function resolveCustomerIdentity(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<ResolvedCustomerIdentity> {
  const [artistsRes, membershipRes, reqRes] = await Promise.all([
    supabase
      .from('artists')
      .select('*')
      .eq('profile_id', userId)
      .order('created_at', { ascending: false }),
    supabase
      .from('studio_memberships')
      .select('studio_id, role')
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle(),
    supabase
      .from('studio_access_requests')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  const membership = membershipRes.data ?? null
  const isStaff = membership ? isStaffRole(membership.role) : false
  const accessRequest = (reqRes.data as AccessRequestRow | null) ?? null
  const candidateArtists = (artistsRes.data as ArtistRow[] | null) ?? []

  // Prefer the artist matching the approved access request's artist_id / studio_id
  let artist: ArtistRow | null = null
  if (accessRequest?.status === 'approved') {
    if (accessRequest.artist_id) {
      artist =
        candidateArtists.find(
          (a) => a.id === accessRequest.artist_id && a.studio_id === accessRequest.studio_id
        ) ?? null
    }
    if (!artist) {
      artist = candidateArtists.find((a) => a.studio_id === accessRequest.studio_id) ?? null
    }
  } else if (!accessRequest || accessRequest.status === 'pending') {
    artist = candidateArtists[0] ?? null
  }

  const { accessState, canAccessPortalData } = computeCustomerAccessState({
    artistRecord: artist,
    accessRequest,
    isStaff,
  })

  const studioId = artist?.studio_id || membership?.studio_id || accessRequest?.studio_id || null

  if (isStaff && !artist) {
    return {
      isStaff,
      studioId,
      artist: null,
      accessRequest,
      accessState,
      canAccessPortalData,
      canSubmitCustomerBooking: false,
      bookingRestrictionReason:
        'You are signed in as studio staff. Please use the internal Studio Console (/bookings) to schedule sessions for artists.',
    }
  }

  if (accessState === 'pending') {
    return {
      isStaff,
      studioId,
      artist,
      accessRequest,
      accessState,
      canAccessPortalData,
      canSubmitCustomerBooking: false,
      bookingRestrictionReason:
        'Your artist access request is still pending studio owner approval.',
    }
  }

  if (accessState === 'revoked') {
    return {
      isStaff,
      studioId,
      artist: null,
      accessRequest,
      accessState,
      canAccessPortalData,
      canSubmitCustomerBooking: false,
      bookingRestrictionReason:
        'Your artist portal access has been revoked. Please contact the studio manager.',
    }
  }

  if (accessState === 'rejected') {
    return {
      isStaff,
      studioId,
      artist: null,
      accessRequest,
      accessState,
      canAccessPortalData,
      canSubmitCustomerBooking: false,
      bookingRestrictionReason:
        'Your artist access request was declined. Please contact the studio manager.',
    }
  }

  if (!artist) {
    return {
      isStaff,
      studioId,
      artist: null,
      accessRequest,
      accessState,
      canAccessPortalData,
      canSubmitCustomerBooking: false,
      bookingRestrictionReason:
        'Your account is approved, but no active artist profile is linked yet. Please ask the studio manager to link your artist profile.',
    }
  }

  return {
    isStaff,
    studioId: artist.studio_id,
    artist,
    accessRequest,
    accessState,
    canAccessPortalData,
    canSubmitCustomerBooking: true,
  }
}
