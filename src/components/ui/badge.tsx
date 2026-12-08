import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider whitespace-nowrap transition-colors',
  {
    variants: {
      variant: {
        default: 'border-border-default bg-bg-surface text-text-secondary',
        gold: 'border-accent-600/35 bg-accent-600/15 text-accent-400',
        magenta: 'border-magenta/35 bg-magenta/15 text-rose',
        success: 'border-status-success/30 bg-status-success/12 text-status-success',
        warning: 'border-status-warning/30 bg-status-warning/12 text-status-warning',
        destructive: 'border-status-error/30 bg-status-error/12 text-status-error',
        info: 'border-status-info/30 bg-status-info/12 text-status-info',
        outline: 'border-border-default bg-transparent text-text-secondary',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
