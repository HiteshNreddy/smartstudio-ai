'use client'

import * as React from 'react'
import { CaretDown } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'

function FormSelect({
  className,
  children,
  ...props
}: React.ComponentProps<'select'>) {
  return (
    <div className="relative">
      <select
        data-slot="select"
        className={cn(
          'flex h-9 w-full appearance-none rounded-lg border border-border-default bg-bg-surface pl-3 pr-9 text-sm text-text-primary transition-colors outline-none focus-visible:border-accent-500 focus-visible:ring-2 focus-visible:ring-accent-500/20 disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        {...props}
      >
        {children}
      </select>
      <CaretDown
        weight="bold"
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 size-3.5 text-text-muted"
      />
    </div>
  )
}

function FieldLabel({
  className,
  required,
  children,
  ...props
}: React.ComponentProps<'label'> & { required?: boolean }) {
  return (
    <label
      className={cn('mb-1.5 block text-xs font-medium text-text-secondary', className)}
      {...props}
    >
      {children}
      {required && <span className="ml-1 text-status-error">*</span>}
    </label>
  )
}

export { FieldLabel, FormSelect }
