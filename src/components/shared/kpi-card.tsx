'use client'

import * as React from 'react'
import Link from 'next/link'
import NumberFlow, { type Format } from '@number-flow/react'
import {
  CalendarCheck,
  ChartLineUp,
  Clock,
  CurrencyInr,
  FolderSimple,
  Sliders,
  UsersThree,
  Waveform,
} from '@phosphor-icons/react'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export type KpiIconName =
  | 'calendar'
  | 'users'
  | 'projects'
  | 'rooms'
  | 'currency'
  | 'chart'
  | 'clock'
  | 'waveform'

const KPI_ICON_MAP: Record<KpiIconName, React.ElementType> = {
  calendar: CalendarCheck,
  users: UsersThree,
  projects: FolderSimple,
  rooms: Sliders,
  currency: CurrencyInr,
  chart: ChartLineUp,
  clock: Clock,
  waveform: Waveform,
}

interface KPICardProps {
  label: string
  value: number
  subtitle?: React.ReactNode
  href?: string
  iconName?: KpiIconName
  icon?: React.ReactNode
  prefix?: string
  suffix?: string
  format?: Format
  accent?: 'default' | 'gold' | 'magenta' | 'success'
  className?: string
}

const VALUE_ACCENTS: Record<NonNullable<KPICardProps['accent']>, string> = {
  default: 'text-text-primary',
  gold: 'text-accent-400',
  magenta: 'text-rose',
  success: 'text-status-success',
}

export function KPICard({
  label,
  value,
  subtitle,
  href,
  iconName,
  icon,
  prefix,
  suffix,
  format,
  accent = 'default',
  className,
}: KPICardProps) {
  const IconComponent = iconName ? KPI_ICON_MAP[iconName] : null

  const cardBody = (
    <Card
      className={cn(
        'group relative transition-all duration-150',
        href && 'hover:border-accent-500/35 hover:bg-bg-elevated cursor-pointer',
        className
      )}
    >
      <CardContent className="p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
            {label}
          </p>
          {(icon || IconComponent) && (
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-bg-surface text-accent-400 transition-colors group-hover:border-accent-600/30">
              {icon ?? (IconComponent && <IconComponent weight="duotone" className="size-4" />)}
            </div>
          )}
        </div>

        <div
          className={cn(
            'mt-3 font-mono text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums',
            VALUE_ACCENTS[accent]
          )}
        >
          <NumberFlow
            value={value}
            prefix={prefix}
            suffix={suffix}
            format={format}
            locales="en-IN"
          />
        </div>

        {subtitle && (
          <p className="mt-1.5 text-xs text-text-secondary truncate">{subtitle}</p>
        )}
      </CardContent>
    </Card>
  )

  if (href) {
    return (
      <Link href={href} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl">
        {cardBody}
      </Link>
    )
  }

  return cardBody
}
