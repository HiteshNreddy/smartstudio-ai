import { loadCustomerPortalContext } from '@/lib/customer/portal-data'
import CustomerBillingView from './customer-billing-view'

export const metadata = {
  title: 'Billing & Receipts — Client Portal',
  description: 'Review studio invoices, payment history, and printable receipts.',
}

export default async function CustomerBillingPage() {
  const ctx = await loadCustomerPortalContext()

  return (
    <CustomerBillingView
      studioName={ctx.studioName}
      invoices={ctx.invoices}
      payments={ctx.payments}
      razorpayConfigured={ctx.razorpayConfigured}
    />
  )
}
