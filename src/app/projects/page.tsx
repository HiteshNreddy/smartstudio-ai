import { createServerSupabaseClient } from '@/lib/supabase/server'
import { isSupabaseConfigured, requireStaffWorkspace } from '@/lib/supabase/auth'
import type { Database } from '@/lib/supabase/database.types'
import ProjectClientView, { type ProjectWithArtist } from './project-client-view'

type ArtistRow = Database['public']['Tables']['artists']['Row']
type DeliverableRow = Database['public']['Tables']['project_deliverables']['Row']

export const metadata = {
  title: 'Projects — SmartStudio AI',
  description: 'Track recording, mixing, and mastering projects.',
}

export default async function ProjectsPage() {
  const configured = isSupabaseConfigured()

  if (!configured) {
    return (
      <ProjectClientView
        projects={[]}
        artists={[]}
        deliverables={[]}
        isConfigured={false}
      />
    )
  }

  const { activeStudio } = await requireStaffWorkspace()
  const supabase = await createServerSupabaseClient()
  const studioId = activeStudio.studio.id

  const [artistsRes, projectsRes, deliverablesRes] = await Promise.all([
    supabase.from('artists').select('*').eq('studio_id', studioId).order('name'),
    supabase
      .from('projects')
      .select('*, artists(name)')
      .eq('studio_id', studioId)
      .order('created_at', { ascending: false }),
    supabase
      .from('project_deliverables')
      .select('*')
      .eq('studio_id', studioId)
      .order('created_at', { ascending: false }),
  ])

  return (
    <ProjectClientView
      projects={(projectsRes.data as unknown as ProjectWithArtist[]) || []}
      artists={(artistsRes.data as ArtistRow[]) || []}
      deliverables={(deliverablesRes.data as DeliverableRow[]) || []}
      isConfigured={true}
      userRole={activeStudio.role}
    />
  )
}
