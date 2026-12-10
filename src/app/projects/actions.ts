'use server'

import { revalidatePath } from 'next/cache'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import {
  isSupabaseConfigured,
  requireAuthenticatedUser,
  getActiveStudio,
  assertStudioRole,
} from '@/lib/supabase/auth'
import type { Database, ProjectStatus } from '@/lib/supabase/database.types'
import {
  buildDeliverableStoragePath,
  isValidUuidString,
  validateDeliverableUpload,
} from '@/lib/storage/validation'

export type ProjectDeliverableRow = Database['public']['Tables']['project_deliverables']['Row']

export interface ProjectActionState {
  error?: string
  success?: string
}

const STAFF_ROLES = ['owner' as const, 'admin' as const, 'engineer' as const]

const VALID_STATUSES: ProjectStatus[] = [
  'in-progress',
  'mixing',
  'mastering',
  'delivered',
  'on-hold',
]

export async function createProjectAction(
  _prevState: ProjectActionState,
  formData: FormData
): Promise<ProjectActionState> {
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
    const studioId = activeStudio.studio.id

    const title = (formData.get('title') as string | null)?.trim()
    const artistId = (formData.get('artist_id') as string | null)?.trim()
    const type = (formData.get('type') as string | null)?.trim() || null
    const rawStatus = (formData.get('status') as string | null)?.trim() || 'in-progress'
    const rawProgress = (formData.get('progress') as string | null)?.trim() || '0'
    const rawTracks = (formData.get('tracks') as string | null)?.trim() || '1'
    const rawDeadline = (formData.get('deadline') as string | null)?.trim()

    if (!title) {
      return { error: 'Project title is required.' }
    }

    if (!artistId) {
      return { error: 'Please select an artist for this project.' }
    }

    if (!VALID_STATUSES.includes(rawStatus as ProjectStatus)) {
      return { error: 'Invalid project status provided.' }
    }

    const progress = parseInt(rawProgress, 10)
    if (isNaN(progress) || progress < 0 || progress > 100) {
      return { error: 'Progress must be a percentage between 0 and 100.' }
    }

    const tracks = parseInt(rawTracks, 10)
    if (isNaN(tracks) || tracks < 1) {
      return { error: 'Track count must be at least 1.' }
    }

    let deadline: string | null = null
    if (rawDeadline) {
      const parsedDeadline = new Date(rawDeadline)
      if (isNaN(parsedDeadline.getTime())) {
        return { error: 'Invalid deadline date format.' }
      }
      deadline = parsedDeadline.toISOString()
    }

    const supabase = await createServerSupabaseClient()

    // Verify artist belongs to this studio
    const { data: artistCheck, error: artistErr } = await supabase
      .from('artists')
      .select('id')
      .eq('id', artistId)
      .eq('studio_id', studioId)
      .single()

    if (artistErr || !artistCheck) {
      return { error: 'Selected artist is not valid for this studio.' }
    }

    type ProjectInsert = Database['public']['Tables']['projects']['Insert']
    const insertPayload: ProjectInsert = {
      studio_id: studioId,
      artist_id: artistId,
      title,
      type,
      status: rawStatus as ProjectStatus,
      progress,
      tracks,
      deadline,
    }

    const { error: insertError } = await supabase
      .from('projects')
      .insert(insertPayload)

    if (insertError) {
      return { error: insertError.message || 'Failed to create project record.' }
    }

    revalidatePath('/projects')
    revalidatePath('/')
    return { success: 'Project created successfully.' }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'An unexpected error occurred.'
    return { error: message }
  }
}

export async function updateProjectAction(
  _prevState: ProjectActionState,
  formData: FormData
): Promise<ProjectActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured. Supply credentials in .env.local.' }
  }

  try {
    await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) {
      return { error: 'No active studio membership found.' }
    }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES)
    const studioId = activeStudio.studio.id

    const id = (formData.get('id') as string | null)?.trim()
    const title = (formData.get('title') as string | null)?.trim()
    const artistId = (formData.get('artist_id') as string | null)?.trim()
    const type = (formData.get('type') as string | null)?.trim() || null
    const rawStatus = (formData.get('status') as string | null)?.trim() || 'in-progress'
    const rawProgress = (formData.get('progress') as string | null)?.trim() || '0'
    const rawTracks = (formData.get('tracks') as string | null)?.trim() || '1'
    const rawDeadline = (formData.get('deadline') as string | null)?.trim()

    if (!id) {
      return { error: 'Project ID is required.' }
    }

    if (!title) {
      return { error: 'Project title is required.' }
    }

    if (!artistId) {
      return { error: 'Please select an artist for this project.' }
    }

    if (!VALID_STATUSES.includes(rawStatus as ProjectStatus)) {
      return { error: 'Invalid project status provided.' }
    }

    const progress = parseInt(rawProgress, 10)
    if (isNaN(progress) || progress < 0 || progress > 100) {
      return { error: 'Progress must be a percentage between 0 and 100.' }
    }

    const tracks = parseInt(rawTracks, 10)
    if (isNaN(tracks) || tracks < 1) {
      return { error: 'Track count must be at least 1.' }
    }

    let deadline: string | null = null
    if (rawDeadline) {
      const parsedDeadline = new Date(rawDeadline)
      if (isNaN(parsedDeadline.getTime())) {
        return { error: 'Invalid deadline date format.' }
      }
      deadline = parsedDeadline.toISOString()
    }

    const supabase = await createServerSupabaseClient()

    // Verify artist belongs to this studio
    const { data: artistCheck, error: artistErr } = await supabase
      .from('artists')
      .select('id')
      .eq('id', artistId)
      .eq('studio_id', studioId)
      .single()

    if (artistErr || !artistCheck) {
      return { error: 'Selected artist is not valid for this studio.' }
    }

    type ProjectUpdate = Database['public']['Tables']['projects']['Update']
    const updatePayload: ProjectUpdate = {
      title,
      artist_id: artistId,
      type,
      status: rawStatus as ProjectStatus,
      progress,
      tracks,
      deadline,
    }

    const { error: updateError } = await supabase
      .from('projects')
      .update(updatePayload)
      .eq('id', id)
      .eq('studio_id', studioId)

    if (updateError) {
      return { error: updateError.message || 'Failed to update project.' }
    }

    revalidatePath('/projects')
    revalidatePath('/')
    return { success: 'Project updated successfully.' }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'An unexpected error occurred.'
    return { error: message }
  }
}

export async function deleteProjectAction(
  _prevState: ProjectActionState,
  formData: FormData
): Promise<ProjectActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured. Supply credentials in .env.local.' }
  }

  try {
    await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) {
      return { error: 'No active studio membership found.' }
    }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES)
    const studioId = activeStudio.studio.id

    const id = (formData.get('id') as string | null)?.trim()
    if (!id) {
      return { error: 'Project ID is required.' }
    }

    const supabase = await createServerSupabaseClient()
    const { error: deleteError } = await supabase
      .from('projects')
      .delete()
      .eq('id', id)
      .eq('studio_id', studioId)

    if (deleteError) {
      return { error: deleteError.message || 'Failed to delete project.' }
    }

    revalidatePath('/projects')
    revalidatePath('/')
    return { success: 'Project deleted successfully.' }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'An unexpected error occurred.'
    return { error: message }
  }
}

export async function uploadDeliverableAction(
  formData: FormData
): Promise<{
  error?: string
  success?: string
  filePath?: string
  deliverable?: ProjectDeliverableRow
}> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    const user = await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) {
      return { error: 'No active studio membership found.' }
    }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES)
    const studioId = activeStudio.studio.id

    const projectId = (formData.get('projectId') as string | null)?.trim()
    const deliverableType = (formData.get('deliverableType') as string | null)?.trim() || 'Master WAV'
    const customLabel = (formData.get('customName') as string | null)?.trim()
    const file = formData.get('file') as File | null

    if (!projectId || !isValidUuidString(projectId)) {
      return { error: 'Valid Project ID is required.' }
    }
    if (!file || !(file instanceof File)) {
      return { error: 'A valid file is required.' }
    }

    const validation = validateDeliverableUpload({
      name: file.name,
      size: file.size,
      type: file.type,
    })
    if (!validation.valid) {
      return { error: validation.error || 'Invalid deliverable file.' }
    }

    const supabase = await createServerSupabaseClient()

    // Verify project belongs to studio
    const { data: project, error: projErr } = await supabase
      .from('projects')
      .select('id, title')
      .eq('id', projectId)
      .eq('studio_id', studioId)
      .single()

    if (projErr || !project) {
      return { error: 'Project not found in current studio.' }
    }

    const deliverableId = crypto.randomUUID()
    const displayFileName = customLabel || file.name
    const filePath = buildDeliverableStoragePath(studioId, projectId, file.name, deliverableId)

    const { error: uploadErr } = await supabase.storage
      .from('project-deliverables')
      .upload(filePath, file, {
        contentType: validation.normalizedMime,
        upsert: false,
      })

    if (uploadErr) {
      return { error: `Storage upload failed: ${uploadErr.message}` }
    }

    const { data: insertedRow, error: insertErr } = await supabase
      .from('project_deliverables')
      .insert({
        id: deliverableId,
        studio_id: studioId,
        project_id: projectId,
        file_name: displayFileName,
        deliverable_type: deliverableType,
        mime_type: validation.normalizedMime,
        file_size_bytes: file.size,
        storage_path: filePath,
        status: 'Ready',
        uploaded_by: user.id,
      })
      .select()
      .single()

    if (insertErr || !insertedRow) {
      // Clean up orphaned storage object immediately on DB failure
      await supabase.storage.from('project-deliverables').remove([filePath]).catch(() => {})
      return { error: insertErr?.message || 'Failed to save deliverable metadata.' }
    }

    revalidatePath('/projects')
    revalidatePath('/customer')
    return {
      success: 'Deliverable uploaded and saved.',
      filePath,
      deliverable: insertedRow,
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'An unexpected error occurred.'
    return { error: message }
  }
}

export async function deleteDeliverableAction(
  deliverableId: string
): Promise<{ error?: string; success?: string }> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    await requireAuthenticatedUser()
    const activeStudio = await getActiveStudio()
    if (!activeStudio) {
      return { error: 'No active studio membership found.' }
    }

    await assertStudioRole(activeStudio.studio.id, STAFF_ROLES)
    const studioId = activeStudio.studio.id

    if (!isValidUuidString(deliverableId)) {
      return { error: 'Invalid deliverable identifier.' }
    }

    const supabase = await createServerSupabaseClient()
    const { data: row, error: fetchErr } = await supabase
      .from('project_deliverables')
      .select('id, storage_path')
      .eq('id', deliverableId)
      .eq('studio_id', studioId)
      .maybeSingle()

    if (fetchErr || !row) {
      return { error: 'Deliverable not found in active studio.' }
    }

    const { error: deleteErr } = await supabase
      .from('project_deliverables')
      .delete()
      .eq('id', deliverableId)
      .eq('studio_id', studioId)

    if (deleteErr) {
      return { error: deleteErr.message }
    }

    if (row.storage_path) {
      await supabase.storage
        .from('project-deliverables')
        .remove([row.storage_path])
        .catch(() => {})
    }

    revalidatePath('/projects')
    revalidatePath('/customer')
    return { success: 'Deliverable deleted.' }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to delete deliverable.' }
  }
}

export async function getDeliverableSignedUrlAction(
  filePath: string
): Promise<{ error?: string; signedUrl?: string }> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    const user = await requireAuthenticatedUser()
    const supabase = await createServerSupabaseClient()

    const parts = filePath.split('/')
    if (parts.length < 3) {
      return { error: 'Invalid deliverable file path structure.' }
    }
    const [studioId, projectId] = parts
    if (!isValidUuidString(studioId) || !isValidUuidString(projectId)) {
      return { error: 'Invalid deliverable path identifiers.' }
    }

    // Check 1: Is user staff for this studio?
    const { data: membership } = await supabase
      .from('studio_memberships')
      .select('role')
      .eq('studio_id', studioId)
      .eq('user_id', user.id)
      .maybeSingle()

    const isStaff =
      membership && STAFF_ROLES.includes(membership.role as (typeof STAFF_ROLES)[number])

    // Check 2: If not staff, is user the linked artist for this project?
    if (!isStaff) {
      const { data: project } = await supabase
        .from('projects')
        .select('artist_id, artists(profile_id)')
        .eq('id', projectId)
        .eq('studio_id', studioId)
        .maybeSingle()

      const artistProfileId = (
        project as unknown as { artists?: { profile_id: string | null } | null }
      )?.artists?.profile_id
      if (!artistProfileId || artistProfileId !== user.id) {
        return { error: 'Unauthorized: You do not have access to download this project deliverable.' }
      }
    }

    const { data, error } = await supabase.storage
      .from('project-deliverables')
      .createSignedUrl(filePath, 120) // 2-minute short-lived signed URL

    if (error || !data?.signedUrl) {
      return { error: error?.message || 'Failed to generate download URL.' }
    }

    return { signedUrl: data.signedUrl }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'An unexpected error occurred.'
    return { error: message }
  }
}
