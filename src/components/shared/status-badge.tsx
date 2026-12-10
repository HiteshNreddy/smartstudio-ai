import * as React from 'react'
import { Badge, type BadgeProps } from '@/components/ui/badge'

const STATUS_VARIANTS: Record<string, BadgeProps['variant']> = {
  // Booking statuses
  confirmed: 'success',
  pending: 'warning',
  in_progress: 'info',
  completed: 'gold',
  cancelled: 'destructive',

  // Project statuses
  'in-progress': 'info',
  mixing: 'gold',
  mastering: 'magenta',
  delivered: 'success',
  'on-hold': 'default',

  // Invoice statuses
  paid: 'success',
  partially_paid: 'gold',
  unpaid: 'warning',
  refunded: 'magenta',
  sent: 'info',
  draft: 'default',
  overdue: 'destructive',

  // Artist / CRM statuses
  active: 'gold',
  warm: 'warning',
  'at risk': 'destructive',
  new: 'magenta',
  'new inquiry': 'magenta',
  inactive: 'default',
  'insufficient data': 'outline',
}

export function StatusBadge({
  status,
  className,
}: {
  status: string
  className?: string
}) {
  const normalized = status.toLowerCase()
  const variant = STATUS_VARIANTS[normalized] ?? 'default'

  return (
    <Badge variant={variant} className={className}>
      {status.replace(/[_-]/g, ' ')}
    </Badge>
  )
}
