'use client'

import * as React from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight } from '@phosphor-icons/react'
import { Input } from '@/components/ui/input'
import {
  AuthAlertBanner,
  SubmitButton,
} from '@/components/auth/auth-form-controls'

export function ForgotPasswordForm({
  action,
}: {
  action: (formData: FormData) => void | Promise<void>
}) {
  const [email, setEmail] = React.useState('')
  const [clientError, setClientError] = React.useState<string | null>(null)

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const trimmed = email.trim()
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      e.preventDefault()
      setClientError('Please enter a valid email address.')
      return
    }
    setClientError(null)
  }

  return (
    <form action={action} onSubmit={handleSubmit} noValidate className="space-y-4">
      {clientError && <AuthAlertBanner variant="error" message={clientError} />}

      <div className="space-y-1.5">
        <label
          htmlFor="email"
          className="block text-xs font-medium text-text-secondary"
        >
          Email Address
        </label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            if (clientError) setClientError(null)
          }}
          placeholder="engineer@muzico.in"
          aria-invalid={Boolean(clientError)}
          required
          autoFocus
        />
      </div>

      <div className="space-y-2.5 pt-2">
        <SubmitButton pendingLabel="Sending recovery link...">
          <span>Send Reset Link</span>
          <ArrowRight weight="bold" className="size-4" />
        </SubmitButton>

        <Link
          href="/login"
          className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-border-default bg-bg-surface px-4 text-xs font-medium text-text-secondary transition-colors hover:bg-bg-hover hover:text-text-primary"
        >
          <ArrowLeft weight="bold" className="size-3.5" />
          <span>Back to Sign In</span>
        </Link>
      </div>
    </form>
  )
}
