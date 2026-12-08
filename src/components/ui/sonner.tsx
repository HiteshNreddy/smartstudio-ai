'use client'

import { Toaster as SonnerToaster, type ToasterProps } from 'sonner'
import {
  CheckCircle,
  Info,
  Warning,
  XCircle,
  SpinnerGap,
} from '@phosphor-icons/react'

export function Toaster({ ...props }: ToasterProps) {
  return (
    <SonnerToaster
      theme="dark"
      position="bottom-right"
      richColors={false}
      closeButton
      icons={{
        success: <CheckCircle weight="fill" className="size-4 text-status-success" />,
        info: <Info weight="fill" className="size-4 text-status-info" />,
        warning: <Warning weight="fill" className="size-4 text-status-warning" />,
        error: <XCircle weight="fill" className="size-4 text-status-error" />,
        loading: <SpinnerGap weight="bold" className="size-4 animate-spin text-accent-400" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            'rounded-xl border border-border-default bg-bg-secondary text-text-primary shadow-xl',
          title: 'text-xs font-semibold text-text-primary',
          description: 'text-xs text-text-secondary',
          actionButton:
            'rounded-lg bg-accent-600 px-2.5 py-1 text-xs font-semibold text-bg-primary hover:bg-accent-300',
          cancelButton:
            'rounded-lg border border-border-default bg-bg-surface px-2.5 py-1 text-xs font-medium text-text-secondary hover:bg-bg-hover',
          closeButton:
            'border-border-default bg-bg-surface text-text-muted hover:text-text-primary',
        },
      }}
      {...props}
    />
  )
}
