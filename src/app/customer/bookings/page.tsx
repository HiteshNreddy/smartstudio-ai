import { loadCustomerPortalContext } from '@/lib/customer/portal-data'
import CustomerBookingsView from './customer-bookings-view'

export const metadata = {
  title: 'Bookings — Client Portal',
  description: 'Browse studio rooms, check availability, and manage recording sessions.',
}

export default async function CustomerBookingsPage() {
  const ctx = await loadCustomerPortalContext()

  return (
    <CustomerBookingsView
      bookings={ctx.bookings}
      busyBookings={ctx.studioRoomBusyBookings}
      rooms={ctx.rooms}
      studioTimezone={ctx.studioTimezone}
      openingHour={ctx.openingHour}
      closingHour={ctx.closingHour}
      canSubmitCustomerBooking={ctx.canSubmitCustomerBooking}
      bookingRestrictionReason={ctx.bookingRestrictionReason}
    />
  )
}
