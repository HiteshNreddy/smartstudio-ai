import * as React from 'react'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

interface EmptyStateProps {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
  children?: React.ReactNode
  className?: string
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  children,
  className,
}: EmptyStateProps) {
  return (
    <Card
      className={cn(
        'border-dashed border-border-default bg-bg-secondary/70 p-8 sm:p-12 text-center',
        className
      )}
    >
      {icon && (
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl border border-accent-600/25 bg-accent-600/10 text-accent-400">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold tracking-tight text-text-primary">{title}</h3>
      {description && (
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-text-secondary">
          {description}
        </p>
      )}
      {children}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </Card>
  )
}
