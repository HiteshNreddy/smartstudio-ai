'use client'

import * as React from 'react'
import { usePathname } from 'next/navigation'
import { DesktopSidebar, MobileTopBar } from '@/components/sidebar'
import { cn } from '@/lib/utils'

export default function LayoutShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = React.useState(false)

  const isAuthPage =
    pathname === '/login' ||
    pathname === '/register' ||
    pathname?.startsWith('/auth') ||
    pathname === '/onboarding' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname?.startsWith('/customer')

  if (isAuthPage) {
    return <main className="min-h-screen">{children}</main>
  }

  return (
    <div className="min-h-screen bg-bg-primary">
      <DesktopSidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
      />
      <MobileTopBar />
      <main
        className={cn(
          'min-h-screen transition-[padding] duration-200 ease-out',
          collapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
        )}
      >
        <div className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          {children}
        </div>
      </main>
    </div>
  )
}
