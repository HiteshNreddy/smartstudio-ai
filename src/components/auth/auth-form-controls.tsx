'use client'

import * as React from 'react'
import { useFormStatus } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  CheckCircle,
  Eye,
  EyeSlash,
  SpinnerGap,
  WarningCircle,
} from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { STUDIO_EASE } from '@/components/shared/motion'
import { cn } from '@/lib/utils'

interface PasswordInputProps
  extends Omit<React.ComponentProps<typeof Input>, 'type'> {
  id: string
  name: string
}

export function PasswordInput({ className, ...props }: PasswordInputProps) {
  const [visible, setVisible] = React.useState(false)

  return (
    <div className="relative">
      <Input
        {...props}
        type={visible ? 'text' : 'password'}
        className={cn('pr-10', className)}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex size-7 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-bg-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={visible ? 'hide' : 'show'}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.85 }}
            transition={{ duration: 0.12 }}
            className="flex items-center justify-center"
          >
            {visible ? (
              <EyeSlash weight="bold" className="size-4" />
            ) : (
              <Eye weight="bold" className="size-4" />
            )}
          </motion.span>
        </AnimatePresence>
      </button>
    </div>
  )
}

export function SubmitButton({
  children,
  pendingLabel,
  className,
  disabled,
}: {
  children: React.ReactNode
  pendingLabel: string
  className?: string
  disabled?: boolean
}) {
  const { pending } = useFormStatus()

  return (
    <Button
      type="submit"
      size="lg"
      disabled={pending || disabled}
      className={cn('w-full', className)}
    >
      {pending ? (
        <>
          <SpinnerGap weight="bold" className="size-4 animate-spin" />
          <span>{pendingLabel}</span>
        </>
      ) : (
        children
      )}
    </Button>
  )
}

export function AuthAlertBanner({
  variant,
  message,
}: {
  variant: 'error' | 'info'
  message: string
}) {
  const isError = variant === 'error'

  return (
    <motion.div
      role={isError ? 'alert' : 'status'}
      data-testid={isError ? 'auth-alert-error' : 'auth-alert-info'}
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: STUDIO_EASE }}
      className={cn(
        'mb-5 flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-xs leading-relaxed',
        isError
          ? 'border-status-error/35 bg-status-error/10 text-status-error'
          : 'border-accent-500/35 bg-accent-600/10 text-accent-300'
      )}
    >
      {isError ? (
        <WarningCircle weight="fill" className="mt-0.5 size-4 shrink-0" />
      ) : (
        <CheckCircle weight="fill" className="mt-0.5 size-4 shrink-0 text-accent-400" />
      )}
      <span>{message}</span>
    </motion.div>
  )
}
