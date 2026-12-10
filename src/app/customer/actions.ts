'use server'

import { revalidatePath } from 'next/cache'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { isSupabaseConfigured, getAuthenticatedUser } from '@/lib/supabase/auth'
import { DEFAULT_STUDIO_TIMEZONE, validateBookingWindow } from '@/lib/bookings/schedule'
import { resolveCustomerIdentity } from '@/lib/customer/identity'

export interface CustomerActionState {
  error?: string
  success?: boolean
}

export async function requestSessionAction(
  _prevState: CustomerActionState,
  formData: FormData
): Promise<CustomerActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    const user = await getAuthenticatedUser()
    if (!user) {
      return { error: 'You must be signed in to request a studio session.' }
    }

    const roomId = formData.get('room_id') as string
    const date = formData.get('date') as string
    const startTimeStr = formData.get('start_time') as string
    const durationHours = parseFloat((formData.get('duration') as string) || '2')
    const notes = (formData.get('notes') as string)?.trim() || null

    if (!roomId) return { error: 'Please choose a recording room.' }
    if (!date || !startTimeStr) return { error: 'Please provide session date and time.' }
    if (isNaN(durationHours) || durationHours <= 0) return { error: 'Invalid session duration.' }

    const supabase = await createServerSupabaseClient()

    // 1. Resolve authoritative customer identity & access status
    const identity = await resolveCustomerIdentity(supabase, user.id)
    if (!identity.canSubmitCustomerBooking || !identity.artist) {
      return {
        error:
          identity.bookingRestrictionReason ||
          'Your account is not yet linked to an active artist profile. Please contact the studio manager.',
      }
    }
    const artist = identity.artist

    // 2. Verify room ownership & load studio timezone/operating hours
    const [{ data: room }, { data: studio }] = await Promise.all([
      supabase
        .from('rooms')
        .select('id')
        .eq('id', roomId)
        .eq('studio_id', artist.studio_id)
        .maybeSingle(),
      supabase
        .from('studios')
        .select('timezone, opening_hour, closing_hour')
        .eq('id', artist.studio_id)
        .single(),
    ])

    if (!room) {
      return { error: 'Selected studio room is unavailable.' }
    }

    const validation = validateBookingWindow({
      date,
      startTime: startTimeStr,
      durationHours,
      timeZone: studio?.timezone || DEFAULT_STUDIO_TIMEZONE,
      openingHour: studio?.opening_hour ?? 8,
      closingHour: studio?.closing_hour ?? 23,
      allowPast: false,
    })

    if (!validation.valid) {
      return { error: validation.error }
    }

    // 3. Insert booking with status: 'pending' (requires studio approval)
    const { error: bookingError } = await supabase.from('bookings').insert({
      studio_id: artist.studio_id,
      artist_id: artist.id,
      room_id: roomId,
      start_time: validation.startIso,
      end_time: validation.endIso,
      status: 'pending',
      notes: notes ? `[Requested by Client] ${notes}` : '[Requested by Client]',
    })

    if (bookingError) {
      if (
        bookingError.code === '23P01' ||
        bookingError.message?.includes('overlapping') ||
        bookingError.message?.includes('no_overlapping_bookings')
      ) {
        return {
          error:
            'This room is already reserved for the selected time slot. Please choose another time.',
        }
      }
      return { error: bookingError.message }
    }

    revalidatePath('/customer')
    revalidatePath('/bookings')
    revalidatePath('/')
    return { success: true }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to submit booking request.' }
  }
}

export async function cancelCustomerBookingAction(
  bookingId: string
): Promise<CustomerActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    const user = await getAuthenticatedUser()
    if (!user) {
      return { error: 'You must be signed in to cancel a booking.' }
    }

    const supabase = await createServerSupabaseClient()
    const { error } = await supabase.rpc('cancel_customer_booking', {
      p_booking_id: bookingId,
    })

    if (error) {
      return { error: error.message }
    }

    revalidatePath('/customer')
    revalidatePath('/customer/bookings')
    revalidatePath('/bookings')
    revalidatePath('/')
    return { success: true }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to cancel booking.' }
  }
}

export async function rescheduleCustomerBookingAction(
  bookingId: string,
  formData: FormData
): Promise<CustomerActionState> {
  if (!isSupabaseConfigured()) {
    return { error: 'Database is not configured.' }
  }

  try {
    const user = await getAuthenticatedUser()
    if (!user) {
      return { error: 'You must be signed in to reschedule a booking.' }
    }

    const roomId = (formData.get('room_id') as string)?.trim()
    const date = (formData.get('date') as string)?.trim()
    const startTimeStr = (formData.get('start_time') as string)?.trim()
    const durationHours = parseFloat((formData.get('duration') as string) || '2')

    if (!roomId || !date || !startTimeStr) {
      return { error: 'Room, date, and start time are required.' }
    }

    const supabase = await createServerSupabaseClient()
    const identity = await resolveCustomerIdentity(supabase, user.id)
    if (!identity.canSubmitCustomerBooking || !identity.artist) {
      return {
        error:
          identity.bookingRestrictionReason ||
          'Your account is not linked to an active artist profile.',
      }
    }
    const artist = identity.artist

    const [{ data: booking }, { data: room }, { data: studio }] = await Promise.all([
      supabase
        .from('bookings')
        .select('id, status, start_time')
        .eq('id', bookingId)
        .eq('artist_id', artist.id)
        .eq('studio_id', artist.studio_id)
        .single(),
      supabase
        .from('rooms')
        .select('id')
        .eq('id', roomId)
        .eq('studio_id', artist.studio_id)
        .maybeSingle(),
      supabase
        .from('studios')
        .select('timezone, opening_hour, closing_hour')
        .eq('id', artist.studio_id)
        .single(),
    ])

    if (!booking) {
      return { error: 'Booking not found.' }
    }
    if (booking.status !== 'pending' && booking.status !== 'confirmed') {
      return { error: `Cannot reschedule a ${booking.status} booking.` }
    }
    if (new Date(booking.start_time).getTime() <= Date.now()) {
      return { error: 'Past or already-started bookings cannot be rescheduled.' }
    }
    if (!room) {
      return { error: 'Selected room is unavailable.' }
    }

    const validation = validateBookingWindow({
      date,
      startTime: startTimeStr,
      durationHours,
      timeZone: studio?.timezone || DEFAULT_STUDIO_TIMEZONE,
      openingHour: studio?.opening_hour ?? 8,
      closingHour: studio?.closing_hour ?? 23,
      allowPast: false,
    })

    if (!validation.valid) {
      return { error: validation.error }
    }

    const { error: updErr } = await supabase
      .from('bookings')
      .update({
        room_id: roomId,
        start_time: validation.startIso,
        end_time: validation.endIso,
        status: 'pending',
        updated_at: new Date().toISOString(),
      })
      .eq('id', booking.id)
      .eq('artist_id', artist.id)
      .eq('studio_id', artist.studio_id)

    if (updErr) {
      if (
        updErr.code === '23P01' ||
        updErr.message?.includes('overlapping') ||
        updErr.message?.includes('no_overlapping_bookings')
      ) {
        return {
          error:
            'This room is already reserved for the selected time slot. Please choose another time.',
        }
      }
      return { error: updErr.message }
    }

    revalidatePath('/customer')
    revalidatePath('/customer/bookings')
    revalidatePath('/bookings')
    revalidatePath('/')
    return { success: true }
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Failed to reschedule booking.' }
  }
}
