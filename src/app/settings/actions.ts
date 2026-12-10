'use server'

import { revalidatePath } from 'next/cache'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import {
  assertStudioRole,
  getActiveStudio,
  isSupabaseConfigured,
  requireAuthenticatedUser,
} from '@/lib/supabase/auth'
import type { Json, UserRole } from '@/lib/supabase/database.types'

export interface SettingsActionState {
  error?: string
  success?: boolean
}

const OWNER_ONLY = ['owner' as const]
const STAFF_ROLES: UserRole[] = ['owner', 'admin', 'engineer']

function isValidIanaTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export async function updateStudioSettingsAction(
  _prevState: SettingsActionState,
  formData: FormData
): Promise<SettingsActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    const user = await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) {
      return { error: 'No active studio found.' }
    }

    await assertStudioRole(activeStudio.studio.id, OWNER_ONLY)

    const name = (formData.get('name') as string)?.trim()
    const timezone = (formData.get('timezone') as string)?.trim() || 'Asia/Kolkata'
    const openingHour = Number.parseInt(formData.get('opening_hour') as string, 10)
    const closingHour = Number.parseInt(formData.get('closing_hour') as string, 10)

    if (!name || name.length < 2 || name.length > 100) {
      return { error: 'Studio name must be between 2 and 100 characters.' }
    }

    if (!isValidIanaTimeZone(timezone)) {
      return { error: 'Invalid IANA timezone identifier (e.g. Asia/Kolkata).' }
    }

    if (
      !Number.isInteger(openingHour) ||
      !Number.isInteger(closingHour) ||
      openingHour < 0 ||
      openingHour > 23 ||
      closingHour < 1 ||
      closingHour > 24 ||
      openingHour >= closingHour
    ) {
      return {
        error:
          'Operating hours must have opening_hour (0–23) strictly earlier than closing_hour (1–24).',
      }
    }

    const supabase = await createServerSupabaseClient()
    const { error } = await supabase
      .from('studios')
      .update({
        name,
        timezone,
        opening_hour: openingHour,
        closing_hour: closingHour,
        updated_at: new Date().toISOString(),
      })
      .eq('id', activeStudio.studio.id)

    if (error) {
      return { error: error.message }
    }

    await supabase.from('audit_logs').insert({
      studio_id: activeStudio.studio.id,
      user_id: user.id,
      action: 'studio_settings_updated',
      entity_type: 'studio',
      entity_id: activeStudio.studio.id,
      details: {
        name,
        timezone,
        opening_hour: openingHour,
        closing_hour: closingHour,
      } as Json,
    })

    revalidatePath('/settings')
    revalidatePath('/bookings')
    revalidatePath('/customer')
    revalidatePath('/')
    return { success: true }
  } catch (err: unknown) {
    return {
      error: err instanceof Error ? err.message : 'Failed to update studio settings.',
    }
  }
}

export async function updateStaffRoleAction(
  membershipId: string,
  newRole: UserRole
): Promise<SettingsActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  if (!STAFF_ROLES.includes(newRole)) {
    return { error: 'Invalid staff role selected.' }
  }

  try {
    await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) {
      return { error: 'No active studio found.' }
    }

    await assertStudioRole(activeStudio.studio.id, OWNER_ONLY)

    const supabase = await createServerSupabaseClient()
    const { error } = await supabase.rpc('update_staff_member_role', {
      p_studio_id: activeStudio.studio.id,
      p_membership_id: membershipId,
      p_new_role: newRole,
    })

    if (error) {
      return { error: error.message }
    }

    revalidatePath('/settings')
    return { success: true }
  } catch (err: unknown) {
    return {
      error: err instanceof Error ? err.message : 'Failed to update staff member role.',
    }
  }
}
