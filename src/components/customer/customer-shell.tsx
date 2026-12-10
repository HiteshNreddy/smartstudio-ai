'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  ArrowLeft,
  Bell,
  CalendarBlank,
  Clock,
  FolderOpen,
  House,
  MusicNotes,
  Receipt,
  SignOut,
  UserCircle,
  XCircle,
} from '@phosphor-icons/react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { StudioLogo } from '@/components/shared/studio-logo'
import { signOut } from '@/app/login/actions'
import type { CustomerAccessState } from '@/lib/auth/workspace-routing'
import type { Database } from '@/lib/supabase/database.types'
import { cn } from '@/lib/utils'

type AccessRequestRow = Database['public']['Tables']['studio_access_requests']['Row']

const CUSTOMER_NAV_ITEMS = [
  { href: '/customer', label: 'Overview', icon: House },
  { href: '/customer/bookings', label: 'Bookings', icon: CalendarBlank },
  { href: '/customer/projects', label: 'Projects', icon: FolderOpen },
  { href: '/customer/music', label: 'Music & Stems', icon: MusicNotes },
  { href: '/customer/billing', label: 'Billing', icon: Receipt },
  { href: '/customer/notifications', label: 'Notifications', icon: Bell },
  { href: '/customer/account', label: 'Account', icon: UserCircle },
]

interface CustomerShellProps {
  studioName: string
  userEmail: string
  isStaff: boolean
  accessState: CustomerAccessState
  accessRequest: AccessRequestRow | null
  children: React.ReactNode
}

export function CustomerShell({
  studioName,
  userEmail,
  isStaff,
  accessState,
  accessRequest,
  children,
}: CustomerShellProps) {
  const pathname = usePathname()

  const isAccountPage = pathname === '/customer/account'

  return (
    <div className="min-h-screen bg-bg-primary pb-16 text-text-primary">
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-bg-secondary/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/customer" className="flex min-w-0 items-center gap-3">
            <StudioLogo size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold text-text-primary">
                  {studioName}
                </span>
                <Badge variant="gold" className="text-[10px]">
                  Artist Portal
                </Badge>
              </div>
              <p className="hidden text-[11px] text-text-tertiary sm:block">
                Client Self-Service Workspace
              </p>
            </div>
          </Link>

          <div className="flex shrink-0 items-center gap-3">
            {isStaff && (
              <Link
                href="/"
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent-400 hover:text-accent-300"
              >
                <ArrowLeft className="size-3.5" />
                Studio Console
              </Link>
            )}
            <form action={signOut}>
              <Button type="submit" variant="outline" size="sm">
                <SignOut className="size-3.5" />
                Sign Out
              </Button>
            </form>
          </div>
        </div>

        {/* Dedicated Customer Navigation */}
        {accessState === 'approved' && (
          <nav
            aria-label="Customer Portal Navigation"
            className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-4 pb-2.5 sm:px-6"
          >
            {CUSTOMER_NAV_ITEMS.map((item) => {
              const Icon = item.icon
              const isActive =
                item.href === '/customer'
                  ? pathname === '/customer'
                  : pathname?.startsWith(item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                    isActive
                      ? 'border border-accent-500/35 bg-accent-600/15 text-accent-400'
                      : 'text-text-secondary hover:bg-bg-hover hover:text-text-primary'
                  )}
                >
                  <Icon weight={isActive ? 'duotone' : 'regular'} className="size-3.5" />
                  <span>{item.label}</span>
                </Link>
              )
            })}
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
        {accessState !== 'approved' && !isAccountPage ? (
          <div className="mx-auto max-w-2xl pt-6">
            {accessState === 'pending' ? (
              <Card className="border-accent-500/30 text-center">
                <CardContent className="space-y-6 p-8">
                  <div className="mx-auto flex size-14 items-center justify-center rounded-xl border border-accent-500/30 bg-accent-500/10 text-accent-400">
                    <Clock weight="duotone" className="size-7" />
                  </div>
                  <div>
                    <Badge variant="warning" className="uppercase tracking-wider">
                      Registration Under Review
                    </Badge>
                    <h1 className="mt-3 text-xl font-bold text-text-primary">
                      Account Pending Studio Approval
                    </h1>
                    <p className="mx-auto mt-2 max-w-md text-sm text-text-secondary">
                      Thank you for registering with {studioName}. Studio management verifies artist
                      accounts before granting access to sessions, stems, and billing.
                    </p>
                  </div>
                  <div className="space-y-2 rounded-xl border border-border-subtle bg-bg-surface/60 p-4 text-left text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-text-muted">Account Email</span>
                      <span className="font-mono text-text-primary">{userEmail}</span>
                    </div>
                    {accessRequest?.requested_artist_name && (
                      <div className="flex justify-between gap-2">
                        <span className="text-text-muted">Artist / Band</span>
                        <span className="font-semibold text-text-primary">
                          {accessRequest.requested_artist_name}
                        </span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ) : (
              <Card className="border-status-error/30 text-center">
                <CardContent className="space-y-5 p-8">
                  <div className="mx-auto flex size-14 items-center justify-center rounded-xl border border-status-error/30 bg-status-error/10 text-status-error">
                    <XCircle weight="duotone" className="size-7" />
                  </div>
                  <div>
                    <Badge variant="destructive" className="uppercase tracking-wider">
                      {accessState === 'revoked' ? 'Portal Access Revoked' : 'Access Request Declined'}
                    </Badge>
                    <h1 className="mt-3 text-xl font-bold text-text-primary">
                      {accessState === 'revoked'
                        ? 'Your Artist Portal Access Was Revoked'
                        : 'Artist Portal Access Unavailable'}
                    </h1>
                    <p className="mx-auto mt-2 max-w-md text-sm text-text-secondary">
                      Please contact {studioName} management to restore or link your artist profile.
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  )
}
