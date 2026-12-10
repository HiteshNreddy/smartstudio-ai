import { createServerSupabaseClient } from '@/lib/supabase/server'
import { isSupabaseConfigured, requireStaffWorkspace } from '@/lib/supabase/auth'
import type { Database } from '@/lib/supabase/database.types'
import RoomClientView from './room-client-view'

type RoomRow = Database['public']['Tables']['rooms']['Row']
type BookingRow = Database['public']['Tables']['bookings']['Row']

export const metadata = {
  title: 'Studio Rooms — SmartStudio AI',
  description: 'Manage recording spaces, live rooms, and studio rates.',
}

export default async function RoomsPage() {
  const configured = isSupabaseConfigured()

  if (!configured) {
    return <RoomClientView rooms={[]} roomActivity={{}} isConfigured={false} />
  }

  const { activeStudio } = await requireStaffWorkspace()

  const supabase = await createServerSupabaseClient()
  const [roomsRes, bookingsRes] = await Promise.all([
    supabase
      .from('rooms')
      .select('*')
      .eq('studio_id', activeStudio.studio.id)
      .order('name'),
    supabase
      .from('bookings')
      .select('id, room_id, start_time, end_time, status')
      .eq('studio_id', activeStudio.studio.id),
  ])

  const rooms = (roomsRes.data as RoomRow[]) || []
  const bookings =
    (bookingsRes.data as Pick<BookingRow, 'id' | 'room_id' | 'start_time' | 'end_time' | 'status'>[]) ||
    []

  const roomActivity: Record<string, { sessions: number; hours: number }> = {}
  for (const room of rooms) {
    const active = bookings.filter((b) => b.room_id === room.id && b.status !== 'cancelled')
    const hours = active.reduce((sum, b) => {
      const diff = new Date(b.end_time).getTime() - new Date(b.start_time).getTime()
      return sum + Math.max(0, diff / (1000 * 60 * 60))
    }, 0)
    roomActivity[room.id] = { sessions: active.length, hours }
  }

  return (
    <RoomClientView
      rooms={rooms}
      roomActivity={roomActivity}
      isConfigured={true}
      userRole={activeStudio.role}
    />
  )
}
