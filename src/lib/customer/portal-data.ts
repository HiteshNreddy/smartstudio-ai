import { redirect } from 'next/navigation'
import type { CustomerAccessState } from '@/lib/auth/workspace-routing'
import { resolveCustomerIdentity } from '@/lib/customer/identity'
import { isSupabaseConfigured, getAuthenticatedUser } from '@/lib/supabase/auth'
import type { Database } from '@/lib/supabase/database.types'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { isRazorpayConfigured } from '@/lib/billing/razorpay'

export type BookingRow = Database['public']['Tables']['bookings']['Row']
export type ProjectRow = Database['public']['Tables']['projects']['Row']
export type InvoiceRow = Database['public']['Tables']['invoices']['Row']
export type PaymentRow = Database['public']['Tables']['payments']['Row']
export type RoomRow = Database['public']['Tables']['rooms']['Row']
export type ArtistRow = Database['public']['Tables']['artists']['Row']
export type AccessRequestRow = Database['public']['Tables']['studio_access_requests']['Row']
export type DeliverableRow = Database['public']['Tables']['project_deliverables']['Row']
export type AudioAnalysisRow = Database['public']['Tables']['audio_analyses']['Row']

export interface BookingWithRoom extends BookingRow {
  rooms?: { name: string; hourly_rate: number | null } | null
}

export interface CustomerNotificationItem {
  id: string
  category: 'access' | 'booking' | 'project' | 'deliverable' | 'billing'
  title: string
  description: string
  timestamp: string
  href: string
}

export interface CustomerPortalContext {
  userId: string
  userEmail: string
  isStaff: boolean
  artist: ArtistRow | null
  accessState: CustomerAccessState
  accessRequest: AccessRequestRow | null
  canAccessPortalData: boolean
  canSubmitCustomerBooking: boolean
  bookingRestrictionReason?: string
  studioName: string
  studioTimezone: string
  openingHour: number
  closingHour: number
  bookings: BookingWithRoom[]
  studioRoomBusyBookings: Array<{
    id: string
    room_id: string
    start_time: string
    end_time: string
    status: string
  }>
  projects: ProjectRow[]
  invoices: InvoiceRow[]
  payments: PaymentRow[]
  rooms: RoomRow[]
  deliverables: DeliverableRow[]
  audioAnalyses: AudioAnalysisRow[]
  notifications: CustomerNotificationItem[]
  razorpayConfigured: boolean
}

export async function loadCustomerPortalContext(): Promise<CustomerPortalContext> {
  if (!isSupabaseConfigured()) {
    redirect('/login')
  }

  const user = await getAuthenticatedUser()
  if (!user) {
    redirect('/login')
  }

  const supabase = await createServerSupabaseClient()

  let resolved = await resolveCustomerIdentity(supabase, user.id)
  let artistRecord = resolved.artist
  const isStaff = resolved.isStaff
  let accessRequest = resolved.accessRequest

  if (!artistRecord && !isStaff && !accessRequest) {
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>
    const requestedName =
      (typeof meta.stage_name === 'string' && meta.stage_name.trim()) ||
      (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
      user.email?.split('@')[0] ||
      'Self-Registered Artist'

    const { error: rpcErr } = await supabase.rpc('register_customer_access_request', {
      p_requested_artist_name: requestedName,
      p_genre: typeof meta.genre === 'string' ? meta.genre : null,
      p_phone: typeof meta.phone === 'string' ? meta.phone : null,
      p_notes: `Email-confirmed artist registration for ${user.email || user.id}`,
    })

    if (!rpcErr) {
      resolved = await resolveCustomerIdentity(supabase, user.id)
      artistRecord = resolved.artist
      accessRequest = resolved.accessRequest
    }
  }

  const accessState = resolved.accessState
  const canAccessPortalData = resolved.canAccessPortalData
  const targetStudioId = resolved.studioId
  let studioName = 'Muzico Studios'
  let studioTimezone = 'Asia/Kolkata'
  let openingHour = 8
  let closingHour = 23

  if (targetStudioId) {
    const { data: studioRow } = await supabase
      .from('studios')
      .select('name, timezone, opening_hour, closing_hour')
      .eq('id', targetStudioId)
      .maybeSingle()
    if (studioRow?.name) studioName = studioRow.name
    if (studioRow?.timezone) studioTimezone = studioRow.timezone
    if (typeof studioRow?.opening_hour === 'number') openingHour = studioRow.opening_hour
    if (typeof studioRow?.closing_hour === 'number') closingHour = studioRow.closing_hour
  }

  let bookings: BookingWithRoom[] = []
  let studioRoomBusyBookings: CustomerPortalContext['studioRoomBusyBookings'] = []
  let projects: ProjectRow[] = []
  let invoices: InvoiceRow[] = []
  let payments: PaymentRow[] = []
  let rooms: RoomRow[] = []
  let deliverables: DeliverableRow[] = []
  let audioAnalyses: AudioAnalysisRow[] = []

  if (canAccessPortalData && targetStudioId) {
    const artistId = artistRecord?.id

    const [bookingsRes, busyRes, projectsRes, invoicesRes, paymentsRes, roomsRes] =
      await Promise.all([
        artistId
          ? supabase
              .from('bookings')
              .select('*, rooms(name, hourly_rate)')
              .eq('artist_id', artistId)
              .order('start_time', { ascending: false })
          : Promise.resolve({ data: [] }),
        supabase
          .from('bookings')
          .select('id, room_id, start_time, end_time, status')
          .eq('studio_id', targetStudioId)
          .neq('status', 'cancelled')
          .gte('end_time', new Date().toISOString()),
        artistId
          ? supabase
              .from('projects')
              .select('*')
              .eq('artist_id', artistId)
              .order('updated_at', { ascending: false })
          : Promise.resolve({ data: [] }),
        artistId
          ? supabase
              .from('invoices')
              .select('*')
              .eq('artist_id', artistId)
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [] }),
        artistId
          ? supabase
              .from('payments')
              .select('*')
              .eq('artist_id', artistId)
              .order('paid_at', { ascending: false })
          : Promise.resolve({ data: [] }),
        supabase.from('rooms').select('*').eq('studio_id', targetStudioId).order('name'),
      ])

    bookings = (bookingsRes.data as unknown as BookingWithRoom[]) || []
    studioRoomBusyBookings =
      (busyRes.data as CustomerPortalContext['studioRoomBusyBookings']) || []
    projects = (projectsRes.data as ProjectRow[]) || []
    invoices = (invoicesRes.data as InvoiceRow[]) || []
    payments = (paymentsRes.data as PaymentRow[]) || []
    rooms = (roomsRes.data as RoomRow[]) || []

    const projectIds = projects.map((p) => p.id)
    if (projectIds.length > 0) {
      const [delivRes, audioRes] = await Promise.all([
        supabase
          .from('project_deliverables')
          .select('*')
          .in('project_id', projectIds)
          .order('created_at', { ascending: false }),
        supabase
          .from('audio_analyses')
          .select('*')
          .in('project_id', projectIds)
          .order('created_at', { ascending: false }),
      ])
      deliverables = (delivRes.data as DeliverableRow[]) || []
      audioAnalyses = (audioRes.data as AudioAnalysisRow[]) || []
    }
  }

  // Build consolidated activity notifications strictly from real DB records
  const notifications: CustomerNotificationItem[] = []

  if (accessRequest) {
    notifications.push({
      id: `req-${accessRequest.id}`,
      category: 'access',
      title: `Portal access ${accessRequest.status}`,
      description:
        accessRequest.status === 'approved'
          ? `Your artist portal access for ${studioName} is active.`
          : accessRequest.notes || `Access status: ${accessRequest.status}.`,
      timestamp: accessRequest.reviewed_at || accessRequest.created_at,
      href: '/customer/account',
    })
  }

  for (const b of bookings.slice(0, 6)) {
    notifications.push({
      id: `bk-${b.id}`,
      category: 'booking',
      title: `Session ${b.status.replace('_', ' ')} — ${b.rooms?.name || 'Studio Room'}`,
      description: b.notes || 'Studio session schedule update.',
      timestamp: b.updated_at || b.created_at,
      href: '/customer/bookings',
    })
  }

  for (const d of deliverables.slice(0, 6)) {
    notifications.push({
      id: `del-${d.id}`,
      category: 'deliverable',
      title: `New deliverable uploaded: ${d.file_name}`,
      description: `${d.deliverable_type} (${d.status}) ready in Music & Stems.`,
      timestamp: d.created_at,
      href: '/customer/music',
    })
  }

  for (const p of projects.slice(0, 4)) {
    notifications.push({
      id: `proj-${p.id}`,
      category: 'project',
      title: `Project update: ${p.title}`,
      description: `Stage: ${p.status || 'in-progress'} · ${p.progress ?? 0}% complete.`,
      timestamp: p.updated_at || p.created_at,
      href: '/customer/projects',
    })
  }

  for (const pay of payments.slice(0, 5)) {
    notifications.push({
      id: `pay-${pay.id}`,
      category: 'billing',
      title: `Payment recorded: ₹${Number(pay.amount).toLocaleString('en-IN')}`,
      description: `Method: ${pay.method.replace('_', ' ').toUpperCase()}${pay.reference ? ` · Ref ${pay.reference}` : ''}`,
      timestamp: pay.paid_at,
      href: '/customer/billing',
    })
  }

  notifications.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  )

  return {
    userId: user.id,
    userEmail: user.email || '',
    isStaff,
    artist: artistRecord,
    accessState,
    accessRequest,
    canAccessPortalData,
    canSubmitCustomerBooking: resolved.canSubmitCustomerBooking,
    bookingRestrictionReason: resolved.bookingRestrictionReason,
    studioName,
    studioTimezone,
    openingHour,
    closingHour,
    bookings,
    studioRoomBusyBookings,
    projects,
    invoices,
    payments,
    rooms,
    deliverables,
    audioAnalyses,
    notifications,
    razorpayConfigured: isRazorpayConfigured(),
  }
}
