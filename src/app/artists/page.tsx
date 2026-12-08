import { redirect } from 'next/navigation'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { isSupabaseConfigured, getActiveStudio, getAuthenticatedUser } from '@/lib/supabase/auth'
import type { Database } from '@/lib/supabase/database.types'
import { isMissingTableError } from '@/lib/ai/crm-service'
import ArtistClientView from './artist-client-view'
import type {
  ArtistBookingSummary,
  ArtistInvoiceSummary,
  ArtistProjectSummary,
} from './artist-detail-workspace'

type ArtistRow = Database['public']['Tables']['artists']['Row']
type AccessRequestRow = Database['public']['Tables']['studio_access_requests']['Row']
type InteractionRow = Database['public']['Tables']['artist_interactions']['Row']

export const metadata = {
  title: 'Artists & CRM — SmartStudio AI',
  description: 'Artist relationship management, AI insights, follow-ups, and interaction history.',
}

export default async function ArtistsPage() {
  const configured = isSupabaseConfigured()

  if (!configured) {
    return <ArtistClientView artists={[]} accessRequests={[]} isConfigured={false} />
  }

  const user = await getAuthenticatedUser()
  if (!user) {
    redirect('/login')
  }

  const activeStudio = await getActiveStudio()
  if (!activeStudio) {
    redirect('/onboarding')
  }

  if (activeStudio.role === 'artist') {
    redirect('/customer')
  }

  const supabase = await createServerSupabaseClient()
  const studioId = activeStudio.studio.id
  const canViewInvoices = activeStudio.role === 'owner' || activeStudio.role === 'admin'

  const [artistsRes, requestsRes, bookingsRes, projectsRes, invoicesRes, interactionsRes] =
    await Promise.all([
      supabase
        .from('artists')
        .select('*')
        .eq('studio_id', studioId)
        .order('created_at', { ascending: false }),
      supabase
        .from('studio_access_requests')
        .select('*')
        .eq('studio_id', studioId)
        .order('created_at', { ascending: false }),
      supabase
        .from('bookings')
        .select('id, artist_id, start_time, end_time, status, notes, rooms(name)')
        .eq('studio_id', studioId)
        .order('start_time', { ascending: false }),
      supabase
        .from('projects')
        .select('id, artist_id, title, type, progress, tracks, deadline, status')
        .eq('studio_id', studioId)
        .order('created_at', { ascending: false }),
      canViewInvoices
        ? supabase
            .from('invoices')
            .select('id, artist_id, amount, status, due_date, created_at')
            .eq('studio_id', studioId)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from('artist_interactions')
        .select('*')
        .eq('studio_id', studioId)
        .order('created_at', { ascending: false }),
    ])

  const interactionsAvailable = !isMissingTableError(interactionsRes.error)

  return (
    <ArtistClientView
      artists={(artistsRes.data as ArtistRow[]) || []}
      accessRequests={(requestsRes.data as AccessRequestRow[]) || []}
      bookings={(bookingsRes.data as unknown as ArtistBookingSummary[]) || []}
      projects={(projectsRes.data as ArtistProjectSummary[]) || []}
      invoices={(invoicesRes.data as ArtistInvoiceSummary[]) || []}
      interactions={interactionsAvailable ? ((interactionsRes.data as InteractionRow[]) || []) : []}
      interactionsAvailable={interactionsAvailable}
      canViewInvoices={canViewInvoices}
      studioName={activeStudio.studio.name}
      currentUserId={user.id}
      isConfigured={true}
      userRole={activeStudio.role}
    />
  )
}
