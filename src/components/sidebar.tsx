'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { motion } from 'motion/react'
import {
  ArrowSquareOut,
  CalendarCheck,
  ChartLineUp,
  FolderSimple,
  Gear,
  List,
  Receipt,
  SidebarSimple,
  SignOut,
  Sliders,
  SquaresFour,
  UsersThree,
  Waveform,
} from '@phosphor-icons/react'
import { signOut } from '@/app/login/actions'
import { StudioLogo } from '@/components/shared/studio-logo'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { STUDIO_EASE } from '@/components/shared/motion'
import { cn } from '@/lib/utils'

interface NavItem {
  href: string
  label: string
  icon: React.ElementType
}

interface NavGroup {
  label: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { href: '/', label: 'Dashboard', icon: SquaresFour },
      { href: '/bookings', label: 'Bookings', icon: CalendarCheck },
      { href: '/rooms', label: 'Rooms', icon: Sliders },
    ],
  },
  {
    label: 'CRM & Production',
    items: [
      { href: '/artists', label: 'Artists & CRM', icon: UsersThree },
      { href: '/projects', label: 'Projects', icon: FolderSimple },
      { href: '/invoices', label: 'Invoices', icon: Receipt },
    ],
  },
  {
    label: 'Studio Intelligence',
    items: [
      { href: '/audio-analysis', label: 'Audio Analysis', icon: Waveform },
      { href: '/analytics', label: 'Analytics', icon: ChartLineUp },
    ],
  },
  {
    label: 'System',
    items: [{ href: '/settings', label: 'Settings', icon: Gear }],
  },
]

function isRouteActive(pathname: string | null, href: string) {
  if (!pathname) return false
  if (href === '/') return pathname === '/'
  return pathname === href || pathname.startsWith(`${href}/`)
}

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/"
      className={cn(
        'flex items-center gap-3 outline-none rounded-lg focus-visible:ring-2 focus-visible:ring-ring',
        compact && 'justify-center'
      )}
    >
      <StudioLogo size="sm" />
      {!compact && (
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-text-primary">
            SmartStudio AI
          </p>
          <p className="truncate font-mono text-[10px] uppercase tracking-widest text-text-muted">
            Studio Console
          </p>
        </div>
      )}
    </Link>
  )
}

function NavList({
  pathname,
  collapsed = false,
  layoutPrefix,
  onNavigate,
}: {
  pathname: string | null
  collapsed?: boolean
  layoutPrefix: string
  onNavigate?: () => void
}) {
  return (
    <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
      {NAV_GROUPS.map((group) => (
        <div key={group.label} className="space-y-1">
          {!collapsed && (
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
              {group.label}
            </p>
          )}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isRouteActive(pathname, item.href)
              const Icon = item.icon

              const linkEl = (
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'group relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    collapsed && 'justify-center px-2',
                    active
                      ? 'text-accent-400'
                      : 'text-text-secondary hover:bg-bg-hover/70 hover:text-text-primary'
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId={`${layoutPrefix}-active-pill`}
                      transition={{ duration: 0.2, ease: STUDIO_EASE }}
                      className="absolute inset-0 rounded-lg border border-accent-600/25 bg-accent-600/12"
                    />
                  )}
                  <Icon
                    weight={active ? 'fill' : 'regular'}
                    className={cn(
                      'relative z-10 size-[18px] shrink-0 transition-colors',
                      active
                        ? 'text-accent-400'
                        : 'text-text-muted group-hover:text-text-primary'
                    )}
                  />
                  {!collapsed && (
                    <span className="relative z-10 truncate">{item.label}</span>
                  )}
                  {!collapsed && active && (
                    <span className="relative z-10 ml-auto size-1.5 rounded-full bg-accent-400" />
                  )}
                </Link>
              )

              return (
                <li key={item.href}>
                  {collapsed ? (
                    <Tooltip>
                      <TooltipTrigger render={linkEl} />
                      <TooltipContent side="right">{item.label}</TooltipContent>
                    </Tooltip>
                  ) : (
                    linkEl
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ))}

      {/* Client Portal Entry */}
      <div className="border-t border-border-subtle pt-4">
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Link
                  href="/customer"
                  onClick={onNavigate}
                  aria-label="Client Portal"
                  className="flex items-center justify-center rounded-lg border border-magenta/30 bg-magenta/12 p-2 text-rose transition-colors hover:bg-magenta/20"
                >
                  <ArrowSquareOut weight="bold" className="size-[18px]" />
                </Link>
              }
            />
            <TooltipContent side="right">Client Portal Preview</TooltipContent>
          </Tooltip>
        ) : (
          <Link
            href="/customer"
            onClick={onNavigate}
            className="flex items-center justify-between rounded-lg border border-accent-600/25 bg-accent-600/10 px-3 py-2 text-xs font-semibold text-accent-400 transition-colors hover:bg-accent-600/18"
          >
            <span>Client Portal</span>
            <ArrowSquareOut weight="bold" className="size-3.5 text-accent-300" />
          </Link>
        )}
      </div>
    </nav>
  )
}

function SignOutFooter({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className="border-t border-border-subtle p-3">
      <form action={signOut}>
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="submit"
                  variant="secondary"
                  size="icon"
                  aria-label="Sign Out"
                  className="w-full hover:border-status-error/30 hover:bg-status-error/12 hover:text-status-error"
                >
                  <SignOut weight="bold" className="size-4" />
                </Button>
              }
            />
            <TooltipContent side="right">Sign Out</TooltipContent>
          </Tooltip>
        ) : (
          <Button
            type="submit"
            variant="secondary"
            className="w-full justify-center hover:border-status-error/30 hover:bg-status-error/12 hover:text-status-error"
          >
            <SignOut weight="bold" className="size-4" />
            <span>Sign Out</span>
          </Button>
        )}
      </form>
    </div>
  )
}

export function DesktopSidebar({
  collapsed,
  onToggleCollapse,
}: {
  collapsed: boolean
  onToggleCollapse: () => void
}) {
  const pathname = usePathname()

  return (
    <aside
      data-testid="desktop-sidebar"
      className={cn(
        'fixed inset-y-0 left-0 z-40 hidden lg:flex flex-col border-r border-border-subtle bg-bg-secondary transition-[width] duration-200 ease-out',
        collapsed ? 'w-[72px]' : 'w-64'
      )}
    >
      <div
        className={cn(
          'flex h-16 items-center border-b border-border-subtle px-4',
          collapsed ? 'justify-center' : 'justify-between'
        )}
      >
        <BrandMark compact={collapsed} />
        {!collapsed && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={onToggleCollapse}
                  aria-label="Collapse sidebar"
                >
                  <SidebarSimple weight="bold" className="size-4" />
                </Button>
              }
            />
            <TooltipContent side="right">Collapse sidebar</TooltipContent>
          </Tooltip>
        )}
      </div>

      {collapsed && (
        <div className="flex justify-center border-b border-border-subtle py-2">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={onToggleCollapse}
                  aria-label="Expand sidebar"
                >
                  <SidebarSimple weight="bold" className="size-4" />
                </Button>
              }
            />
            <TooltipContent side="right">Expand sidebar</TooltipContent>
          </Tooltip>
        </div>
      )}

      <NavList
        pathname={pathname}
        collapsed={collapsed}
        layoutPrefix="desktop-sidebar"
      />

      <SignOutFooter collapsed={collapsed} />
    </aside>
  )
}

export function MobileTopBar() {
  const pathname = usePathname()
  const [open, setOpen] = React.useState(false)

  return (
    <header
      data-testid="mobile-topbar"
      className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border-subtle bg-bg-secondary/95 px-4 backdrop-blur-md lg:hidden"
    >
      <BrandMark />

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger
          render={
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="Open navigation menu"
              data-testid="mobile-menu-trigger"
            >
              <List weight="bold" className="size-5" />
            </Button>
          }
        />
        <SheetContent side="left" className="w-72 p-0" data-testid="mobile-nav-drawer">
          <SheetHeader className="h-14 justify-center px-4 py-0">
            <SheetTitle className="sr-only">SmartStudio AI Navigation</SheetTitle>
            <SheetDescription className="sr-only">
              Navigate studio modules, client CRM, audio analysis, and settings.
            </SheetDescription>
            <BrandMark />
          </SheetHeader>
          <NavList
            pathname={pathname}
            layoutPrefix="mobile-drawer"
            onNavigate={() => setOpen(false)}
          />
          <SignOutFooter />
        </SheetContent>
      </Sheet>
    </header>
  )
}

export default DesktopSidebar
