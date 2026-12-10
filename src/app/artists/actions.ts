'use server'

import { revalidatePath } from 'next/cache'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import {
  isSupabaseConfigured,
  requireAuthenticatedUser,
  getActiveStudio,
  assertStudioRole,
} from '@/lib/supabase/auth'
import type { Database, InteractionType } from '@/lib/supabase/database.types'
import { isMissingTableError, isValidUuid } from '@/lib/ai/crm-service'

export interface ArtistActionState {
  error?: string
  success?: boolean
}

export interface InteractionActionState {
  error?: string
  success?: boolean
  interaction?: Database['public']['Tables']['artist_interactions']['Row']
}

const VALID_INTERACTION_TYPES: readonly InteractionType[] = [
  'call',
  'meeting',
  'whatsapp',
  'email',
  'note',
] as const

const STAFF_ROLES = ['owner' as const, 'admin' as const, 'engineer' as const]

const VALID_ARTIST_STATUSES = ['new', 'active', 'inactive'] as const

export async function createArtistAction(
  _prevState: ArtistActionState,
  formData: FormData
): Promise<ArtistActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured. Supply credentials in .env.local.' }
  }

  try {
    await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) {
      return { error: 'No active studio membership found. Please create or join a studio first.' }
    }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES)

    const name = (formData.get('name') as string)?.trim()
    const genre = (formData.get('genre') as string)?.trim() || null
    const email = (formData.get('email') as string)?.trim() || null
    const phone = (formData.get('phone') as string)?.trim() || null
    const status = (formData.get('status') as string)?.trim() || 'new'

    if (!name || name.length < 2) {
      return { error: 'Artist name must be at least 2 characters.' }
    }

    if (!VALID_ARTIST_STATUSES.includes(status as typeof VALID_ARTIST_STATUSES[number])) {
      return { error: 'Invalid artist status provided.' }
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { error: 'Invalid email address format.' }
    }

    const supabase = await createServerSupabaseClient()
    const { error } = await supabase.from('artists').insert({
      studio_id: activeStudio.studio.id,
      name,
      genre,
      email,
      phone,
      status,
    })

    if (error) {
      return { error: error.message }
    }

    revalidatePath('/artists')
    revalidatePath('/')
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create artist.'
    return { error: msg }
  }
}

export async function updateArtistAction(
  _prevState: ArtistActionState,
  formData: FormData
): Promise<ArtistActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) {
      return { error: 'No active studio found.' }
    }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES)

    const id = formData.get('id') as string
    const name = (formData.get('name') as string)?.trim()
    const genre = (formData.get('genre') as string)?.trim() || null
    const email = (formData.get('email') as string)?.trim() || null
    const phone = (formData.get('phone') as string)?.trim() || null
    const status = (formData.get('status') as string)?.trim() || 'active'

    if (!id) return { error: 'Missing artist ID.' }
    if (!name || name.length < 2) return { error: 'Artist name must be at least 2 characters.' }
    if (!VALID_ARTIST_STATUSES.includes(status as typeof VALID_ARTIST_STATUSES[number])) {
      return { error: 'Invalid artist status provided.' }
    }

    const supabase = await createServerSupabaseClient()
    const { error } = await supabase
      .from('artists')
      .update({ name, genre, email, phone, status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('studio_id', activeStudio.studio.id)

    if (error) return { error: error.message }

    revalidatePath('/artists')
    revalidatePath('/')
    return { success: true }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to update artist.' }
  }
}

export async function deleteArtistAction(artistId: string): Promise<ArtistActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) return { error: 'No active studio found.' }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES)

    const supabase = await createServerSupabaseClient()
    const { error } = await supabase
      .from('artists')
      .delete()
      .eq('id', artistId)
      .eq('studio_id', activeStudio.studio.id)

    if (error) return { error: error.message }

    revalidatePath('/artists')
    revalidatePath('/')
    return { success: true }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to delete artist.' }
  }
}

export async function approveAccessRequestAction(
  requestId: string,
  artistIdToLink?: string
): Promise<ArtistActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    const user = await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) return { error: 'No active studio found.' }

    // Only Owner and Admin can approve customer access
    await assertStudioRole(activeStudio.studio.id, ['owner', 'admin'])

    const supabase = await createServerSupabaseClient()
    const studioId = activeStudio.studio.id

    // Prefer hardened atomic RPC (advisory lock + concurrent link protection)
    const { error: rpcErr } = await supabase.rpc('approve_studio_access_request', {
      p_request_id: requestId,
      p_target_artist_id: artistIdToLink || null,
    })

    if (!rpcErr) {
      revalidatePath('/artists')
      revalidatePath('/customer')
      revalidatePath('/')
      return { success: true }
    }

    const isMissingLegacySignature =
      rpcErr.code === '42883' ||
      rpcErr.message?.toLowerCase().includes('approve_studio_access_request')

    if (!isMissingLegacySignature) {
      return { error: rpcErr.message }
    }

    // Fallback path for environments before migration 20261209120000 is applied
    const { data: request, error: reqErr } = await supabase
      .from('studio_access_requests')
      .select('*')
      .eq('id', requestId)
      .eq('studio_id', studioId)
      .single()

    if (reqErr || !request) {
      return { error: 'Access request not found.' }
    }

    if (request.status !== 'pending') {
      return { error: `Access request has already been resolved (${request.status}).` }
    }

    let targetArtistId = artistIdToLink

    if (!targetArtistId) {
      const { data: newArtist, error: createErr } = await supabase
        .from('artists')
        .insert({
          studio_id: studioId,
          name: request.requested_artist_name,
          genre: request.genre,
          phone: request.phone,
          profile_id: request.user_id,
          status: 'active',
        })
        .select('id')
        .single()

      if (createErr || !newArtist) {
        return { error: createErr?.message || 'Failed to create artist record.' }
      }
      targetArtistId = newArtist.id
    } else {
      const { data: existingArtist } = await supabase
        .from('artists')
        .select('id, profile_id')
        .eq('id', targetArtistId)
        .eq('studio_id', studioId)
        .single()

      if (!existingArtist) {
        return { error: 'Target artist not found in this studio.' }
      }
      if (existingArtist.profile_id && existingArtist.profile_id !== request.user_id) {
        return { error: 'Artist record is already linked to another client account.' }
      }

      const { error: linkErr } = await supabase
        .from('artists')
        .update({
          profile_id: request.user_id,
          status: 'active',
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetArtistId)
        .eq('studio_id', studioId)

      if (linkErr) {
        return { error: linkErr.message }
      }
    }

    const { error: updateReqErr } = await supabase
      .from('studio_access_requests')
      .update({
        status: 'approved',
        artist_id: targetArtistId,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', requestId)
      .eq('studio_id', studioId)

    if (updateReqErr) {
      return { error: updateReqErr.message }
    }

    revalidatePath('/artists')
    revalidatePath('/customer')
    revalidatePath('/')
    return { success: true }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to approve access request.' }
  }
}

export async function rejectAccessRequestAction(
  requestId: string,
  notes?: string
): Promise<ArtistActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    const user = await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) return { error: 'No active studio found.' }

    await assertStudioRole(activeStudio.studio.id, ['owner', 'admin'])

    const supabase = await createServerSupabaseClient()
    const { error } = await supabase
      .from('studio_access_requests')
      .update({
        status: 'rejected',
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
        notes: notes || 'Application declined by studio management',
        updated_at: new Date().toISOString(),
      })
      .eq('id', requestId)
      .eq('studio_id', activeStudio.studio.id)

    if (error) return { error: error.message }

    revalidatePath('/artists')
    revalidatePath('/customer')
    return { success: true }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to reject access request.' }
  }
}

export async function unlinkArtistProfileAction(artistId: string): Promise<ArtistActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    const user = await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) return { error: 'No active studio found.' }

    await assertStudioRole(activeStudio.studio.id, ['owner', 'admin'])

    const supabase = await createServerSupabaseClient()
    const studioId = activeStudio.studio.id

    const { error: rpcErr } = await supabase.rpc('revoke_customer_studio_access', {
      p_studio_id: studioId,
      p_artist_id: artistId,
      p_notes: 'Portal link revoked by studio management',
    })

    if (rpcErr) {
      const isMissingRpc =
        rpcErr.code === '42883' ||
        rpcErr.message?.toLowerCase().includes('revoke_customer_studio_access')

      if (!isMissingRpc) {
        return { error: rpcErr.message }
      }

      const { error: unlinkErr } = await supabase
        .from('artists')
        .update({ profile_id: null, updated_at: new Date().toISOString() })
        .eq('id', artistId)
        .eq('studio_id', studioId)

      if (unlinkErr) return { error: unlinkErr.message }

      await supabase
        .from('studio_access_requests')
        .update({
          status: 'revoked',
          reviewed_by: user.id,
          reviewed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('studio_id', studioId)
        .eq('artist_id', artistId)
    }

    revalidatePath('/artists')
    revalidatePath('/customer')
    return { success: true }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to unlink profile.' }
  }
}

export async function createArtistInteractionAction(input: {
  artistId: string
  interactionType: InteractionType
  notes: string
  followUpDate?: string | null
}): Promise<InteractionActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    const user = await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) return { error: 'No active studio found.' }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES)

    const artistId = input.artistId?.trim()
    if (!artistId || !isValidUuid(artistId)) {
      return { error: 'Invalid artist identifier.' }
    }

    if (!VALID_INTERACTION_TYPES.includes(input.interactionType)) {
      return { error: 'Invalid interaction type.' }
    }

    const notes = input.notes?.trim()
    if (!notes || notes.length < 2 || notes.length > 2000) {
      return { error: 'Interaction notes must be between 2 and 2000 characters.' }
    }

    const followUpDate = input.followUpDate?.trim() || null
    if (followUpDate && !/^\d{4}-\d{2}-\d{2}$/.test(followUpDate)) {
      return { error: 'Follow-up date must be in YYYY-MM-DD format.' }
    }

    const supabase = await createServerSupabaseClient()
    const studioId = activeStudio.studio.id

    // Verify artist belongs to active studio
    const { data: artistRow, error: artistErr } = await supabase
      .from('artists')
      .select('id')
      .eq('id', artistId)
      .eq('studio_id', studioId)
      .single()

    if (artistErr || !artistRow) {
      return { error: 'Artist does not belong to your active studio.' }
    }

    const { data, error } = await supabase
      .from('artist_interactions')
      .insert({
        studio_id: studioId,
        artist_id: artistId,
        interaction_type: input.interactionType,
        notes,
        follow_up_date: followUpDate,
        created_by: user.id,
      })
      .select()
      .single()

    if (error) {
      if (isMissingTableError(error)) {
        return {
          error:
            'Artist interaction timeline migration has not been applied to the database yet.',
        }
      }
      return { error: error.message }
    }

    revalidatePath('/artists')
    return { success: true, interaction: data }
  } catch (err: unknown) {
    return {
      error: err instanceof Error ? err.message : 'Failed to log interaction.',
    }
  }
}

export async function updateArtistInteractionAction(input: {
  interactionId: string
  interactionType: InteractionType
  notes: string
  followUpDate?: string | null
}): Promise<InteractionActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) return { error: 'No active studio found.' }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES)

    const interactionId = input.interactionId?.trim()
    if (!interactionId || !isValidUuid(interactionId)) {
      return { error: 'Invalid interaction identifier.' }
    }

    if (!VALID_INTERACTION_TYPES.includes(input.interactionType)) {
      return { error: 'Invalid interaction type.' }
    }

    const notes = input.notes?.trim()
    if (!notes || notes.length < 2 || notes.length > 2000) {
      return { error: 'Interaction notes must be between 2 and 2000 characters.' }
    }

    const followUpDate = input.followUpDate?.trim() || null
    if (followUpDate && !/^\d{4}-\d{2}-\d{2}$/.test(followUpDate)) {
      return { error: 'Follow-up date must be in YYYY-MM-DD format.' }
    }

    const supabase = await createServerSupabaseClient()
    const { data, error } = await supabase
      .from('artist_interactions')
      .update({
        interaction_type: input.interactionType,
        notes,
        follow_up_date: followUpDate,
      })
      .eq('id', interactionId)
      .eq('studio_id', activeStudio.studio.id)
      .select()
      .single()

    if (error) {
      if (isMissingTableError(error)) {
        return {
          error:
            'Artist interaction timeline migration has not been applied to the database yet.',
        }
      }
      return { error: error.message }
    }

    revalidatePath('/artists')
    return { success: true, interaction: data }
  } catch (err: unknown) {
    return {
      error: err instanceof Error ? err.message : 'Failed to update interaction.',
    }
  }
}

export async function deleteArtistInteractionAction(
  interactionId: string
): Promise<ArtistActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) return { error: 'No active studio found.' }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES)

    if (!interactionId || !isValidUuid(interactionId)) {
      return { error: 'Invalid interaction identifier.' }
    }

    const supabase = await createServerSupabaseClient()
    const { error } = await supabase
      .from('artist_interactions')
      .delete()
      .eq('id', interactionId)
      .eq('studio_id', activeStudio.studio.id)

    if (error) {
      if (isMissingTableError(error)) {
        return {
          error:
            'Artist interaction timeline migration has not been applied to the database yet.',
        }
      }
      return { error: error.message }
    }

    revalidatePath('/artists')
    return { success: true }
  } catch (err: unknown) {
    return {
      error: err instanceof Error ? err.message : 'Failed to delete interaction.',
    }
  }
}
