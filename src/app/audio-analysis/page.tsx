import { Suspense } from 'react'
import { AudioAnalysisSkeleton } from '@/components/shared/loading-skeletons'
import { isSupabaseConfigured, requireStaffWorkspace } from '@/lib/supabase/auth'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import type { Database } from '@/lib/supabase/database.types'
import AudioAnalysisClientView, { type AudioProjectOption } from './audio-analysis-client-view'

type AudioAnalysisRow = Database['public']['Tables']['audio_analyses']['Row']

export const metadata = {
  title: 'Audio Analysis — SmartStudio AI',
  description: 'In-browser DSP audio metering, sample peak analysis, and mix diagnostics.',
}

async function AudioAnalysisContent() {
  if (!isSupabaseConfigured()) {
    return (
      <AudioAnalysisClientView
        studioName="Muzico Studio"
        userRole="engineer"
        projects={[]}
        savedAnalyses={[]}
      />
    )
  }

  const { activeStudio } = await requireStaffWorkspace()
  const supabase = await createServerSupabaseClient()
  const studioId = activeStudio.studio.id

  const [projectsRes, analysesRes] = await Promise.all([
    supabase
      .from('projects')
      .select('id, title, artists(name)')
      .eq('studio_id', studioId)
      .order('created_at', { ascending: false }),
    supabase
      .from('audio_analyses')
      .select('*')
      .eq('studio_id', studioId)
      .order('created_at', { ascending: false }),
  ])

  return (
    <AudioAnalysisClientView
      studioId={studioId}
      studioName={activeStudio.studio.name}
      userRole={activeStudio.role}
      projects={(projectsRes.data as unknown as AudioProjectOption[]) || []}
      savedAnalyses={(analysesRes.data as AudioAnalysisRow[]) || []}
    />
  )
}

export default function AudioAnalysisPage() {
  return (
    <Suspense fallback={<AudioAnalysisSkeleton />}>
      <AudioAnalysisContent />
    </Suspense>
  )
}
