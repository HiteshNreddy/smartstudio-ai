import Link from 'next/link'
import { ShieldWarning } from '@phosphor-icons/react/dist/ssr'
import { PageHeader } from '@/components/shared/page-header'
import { Card, CardContent } from '@/components/ui/card'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { isSupabaseConfigured, requireStaffWorkspace } from '@/lib/supabase/auth'
import { isBillingRole } from '@/lib/auth/workspace-routing'
import type { Database } from '@/lib/supabase/database.types'
import InvoiceClientView, { type EnrichedInvoice } from './invoice-client-view'

type InvoiceRow = Database['public']['Tables']['invoices']['Row']
type ArtistRow = Database['public']['Tables']['artists']['Row']
type BookingRow = Database['public']['Tables']['bookings']['Row']
type RoomRow = Database['public']['Tables']['rooms']['Row']
type PaymentRow = Database['public']['Tables']['payments']['Row']

export const metadata = {
  title: 'Invoices & Billing — SmartStudio AI',
  description: 'Manage client billing, session invoices, and payments.',
}

export default async function InvoicesPage() {
  const configured = isSupabaseConfigured()

  if (!configured) {
    return (
      <InvoiceClientView
        invoices={[]}
        artists={[]}
        bookings={[]}
        rooms={[]}
        isConfigured={false}
      />
    )
  }

  const { activeStudio } = await requireStaffWorkspace()

  if (!isBillingRole(activeStudio.role)) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Invoices & Billing"
          description="Manage recording session billings, outstanding client receipts, and INR ledger history."
        />
        <Card className="border-status-warning/35 bg-status-warning/10">
          <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <ShieldWarning weight="duotone" className="mt-0.5 size-6 shrink-0 text-status-warning" />
              <div>
                <h2 className="text-sm font-semibold text-text-primary">
                  Billing Access Restricted
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                  Financial invoices and billing operations are restricted to Studio Owners and
                  Admins. Your active role is <span className="font-mono">{activeStudio.role}</span>.
                </p>
              </div>
            </div>
            <Link
              href="/"
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-border-default bg-bg-surface px-4 text-xs font-medium text-text-primary transition-colors hover:bg-bg-hover"
            >
              Return to Dashboard
            </Link>
          </CardContent>
        </Card>
      </div>
    )
  }

  const supabase = await createServerSupabaseClient()
  const studioId = activeStudio.studio.id

  // Fetch invoices, artists, bookings, rooms, and payments in parallel
  const [invoicesRes, artistsRes, bookingsRes, roomsRes, paymentsRes] = await Promise.all([
    supabase
      .from('invoices')
      .select('*')
      .eq('studio_id', studioId)
      .order('created_at', { ascending: false }),
    supabase
      .from('artists')
      .select('*')
      .eq('studio_id', studioId)
      .order('name'),
    supabase
      .from('bookings')
      .select('*')
      .eq('studio_id', studioId)
      .order('start_time', { ascending: false }),
    supabase
      .from('rooms')
      .select('*')
      .eq('studio_id', studioId)
      .order('name'),
    supabase
      .from('payments')
      .select('*')
      .eq('studio_id', studioId)
      .order('paid_at', { ascending: false }),
  ])

  const rawInvoices = (invoicesRes.data as InvoiceRow[]) || []
  const artists = (artistsRes.data as ArtistRow[]) || []
  const bookings = (bookingsRes.data as BookingRow[]) || []
  const rooms = (roomsRes.data as RoomRow[]) || []
  const payments = (paymentsRes.data as PaymentRow[]) || []

  const invoices: EnrichedInvoice[] = rawInvoices.map((inv) => ({
    ...inv,
    artist: artists.find((a) => a.id === inv.artist_id) || null,
    booking: bookings.find((b) => b.id === inv.booking_id) || null,
    payments: payments.filter((p) => p.invoice_id === inv.id),
  }))

  return (
    <InvoiceClientView
      invoices={invoices}
      artists={artists}
      bookings={bookings}
      rooms={rooms}
      isConfigured={true}
      userRole={activeStudio.role}
      studioName={activeStudio.studio.name}
    />
  )
}
