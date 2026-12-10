import { loadCustomerPortalContext } from '@/lib/customer/portal-data'
import { CustomerShell } from '@/components/customer/customer-shell'

export default async function CustomerLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const ctx = await loadCustomerPortalContext()

  return (
    <CustomerShell
      studioName={ctx.studioName}
      userEmail={ctx.userEmail}
      isStaff={ctx.isStaff}
      accessState={ctx.accessState}
      accessRequest={ctx.accessRequest}
    >
      {children}
    </CustomerShell>
  )
}
