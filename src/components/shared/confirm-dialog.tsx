'use client'

import * as React from 'react'
import { Warning } from '@phosphor-icons/react'
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'

interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'destructive' | 'default'
  isPending?: boolean
  onConfirm: () => void
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'destructive',
  isPending = false,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex items-start gap-3">
            <div
              className={
                variant === 'destructive'
                  ? 'flex size-9 shrink-0 items-center justify-center rounded-lg border border-status-error/30 bg-status-error/12 text-status-error'
                  : 'flex size-9 shrink-0 items-center justify-center rounded-lg border border-accent-600/30 bg-accent-600/12 text-accent-400'
              }
            >
              <Warning weight="duotone" className="size-4" />
            </div>
            <div className="space-y-1">
              <AlertDialogTitle>{title}</AlertDialogTitle>
              <AlertDialogDescription>{description}</AlertDialogDescription>
            </div>
          </div>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose
            render={
              <Button variant="secondary" disabled={isPending}>
                {cancelLabel}
              </Button>
            }
          />
          <Button
            variant={variant === 'destructive' ? 'destructive' : 'default'}
            disabled={isPending}
            onClick={() => {
              onConfirm()
            }}
          >
            {isPending ? 'Working...' : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
