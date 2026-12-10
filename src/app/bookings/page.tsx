import { createServerSupabaseClient } from '@/lib/supabase/server'
import { isSupabaseConfigured, requireStaffWorkspace } from '@/lib/supabase/auth'
import type { Database } from '@/lib/supabase/database.types'
import BookingClientView, { type BookingWithDetails } from './booking-client-view'

type RoomRow = Database['public']['Tables']['rooms']['Row']
type ArtistRow = Database['public']['Tables']['artists']['Row']

export const metadata = {
  title: 'Bookings — SmartStudio AI',
  description: 'Studio session booking calendar and schedule management.',
}

export default async function BookingsPage() {
  const configured = isSupabaseConfigured()

  if (!configured) {
    return (
      <BookingClientView
        bookings={[]}
        rooms={[]}
        artists={[]}
        isConfigured={false}
      />
    )
  }

  const { activeStudio } = await requireStaffWorkspace()

  const supabase = await createServerSupabaseClient()

  // Fetch studio schedule settings + rooms + artists + bookings
  const [{ data: studioSettings }, { data: rooms }, { data: artists }, { data: bookings }] =
    await Promise.all([
      supabase
        .from('studios')
        .select('timezone, opening_hour, closing_hour')
        .eq('id', activeStudio.studio.id)
        .single(),
      supabase
        .from('rooms')
        .select('*')
        .eq('studio_id', activeStudio.studio.id)
        .order('name'),
      supabase
        .from('artists')
        .select('*')
        .eq('studio_id', activeStudio.studio.id)
        .order('name'),
      supabase
        .from('bookings')
        .select('*, rooms(name), artists(name)')
        .eq('studio_id', activeStudio.studio.id)
        .order('start_time', { ascending: false }),
    ])

  return (
    <BookingClientView
      bookings={(bookings as unknown as BookingWithDetails[]) || []}
      rooms={(rooms as RoomRow[]) || []}
      artists={(artists as ArtistRow[]) || []}
      isConfigured={true}
      userRole={activeStudio.role}
      studioTimezone={studioSettings?.timezone || 'Asia/Kolkata'}
      openingHour={studioSettings?.opening_hour ?? 8}
      closingHour={studioSettings?.closing_hour ?? 23}
    />
  )
}
