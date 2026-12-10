import Link from 'next/link'
import { Bell } from '@phosphor-icons/react/dist/ssr'
import { EmptyState } from '@/components/shared/empty-state'
import { PageHeader } from '@/components/shared/page-header'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { loadCustomerPortalContext } from '@/lib/customer/portal-data'

export const metadata = {
  title: 'Notifications — Client Portal',
  description: 'Consolidated studio activity feed for bookings, deliverables, projects, and billing.',
}

export default async function CustomerNotificationsPage() {
  const ctx = await loadCustomerPortalContext()

  return (
    <div className="space-y-6">
      <PageHeader
        title="Studio Notifications"
        description="Verified activity across access status, session approvals, uploaded deliverables, and payments."
      />

      {ctx.notifications.length === 0 ? (
        <EmptyState
          icon={<Bell weight="duotone" className="size-6 text-accent-400" />}
          title="No notifications yet"
          description="Updates from bookings, uploaded stems, and invoices will appear here."
        />
      ) : (
        <div className="space-y-3">
          {ctx.notifications.map((item) => (
            <Link key={item.id} href={item.href} className="block">
              <Card className="transition-colors hover:border-border-default">
                <CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="font-mono uppercase text-[10px]">
                        {item.category}
                      </Badge>
                      <p className="text-sm font-semibold text-text-primary">{item.title}</p>
                    </div>
                    <p className="text-xs text-text-secondary">{item.description}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-text-muted">
                    {new Date(item.timestamp).toLocaleString('en-IN')}
                  </span>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
