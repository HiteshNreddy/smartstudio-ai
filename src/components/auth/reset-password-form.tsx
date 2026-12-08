'use client'

import * as React from 'react'
import Link from 'next/link'
import { ArrowRight } from '@phosphor-icons/react'
import {
  AuthAlertBanner,
  PasswordInput,
  SubmitButton,
} from '@/components/auth/auth-form-controls'

export function ResetPasswordForm({
  action,
}: {
  action: (formData: FormData) => void | Promise<void>
}) {
  const [password, setPassword] = React.useState('')
  const [confirmPassword, setConfirmPassword] = React.useState('')
  const [clientError, setClientError] = React.useState<string | null>(null)

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (!password || password.length < 8) {
      e.preventDefault()
      setClientError('Password must be at least 8 characters long.')
      return
    }
    if (password !== confirmPassword) {
      e.preventDefault()
      setClientError('Passwords do not match. Please verify both fields.')
      return
    }
    setClientError(null)
  }

  return (
    <form action={action} onSubmit={handleSubmit} noValidate className="space-y-4">
      {clientError && <AuthAlertBanner variant="error" message={clientError} />}

      <div className="space-y-1.5">
        <label
          htmlFor="password"
          className="block text-xs font-medium text-text-secondary"
        >
          New Password
        </label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value)
            if (clientError) setClientError(null)
          }}
          placeholder="At least 8 characters"
          minLength={8}
          aria-invalid={Boolean(clientError && password.length < 8)}
          required
          autoFocus
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="confirmPassword"
          className="block text-xs font-medium text-text-secondary"
        >
          Confirm New Password
        </label>
        <PasswordInput
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value)
            if (clientError) setClientError(null)
          }}
          placeholder="Re-enter your new password"
          minLength={8}
          aria-invalid={Boolean(clientError && password !== confirmPassword)}
          required
        />
      </div>

      <div className="space-y-2.5 pt-2">
        <SubmitButton pendingLabel="Updating password...">
          <span>Update Password</span>
          <ArrowRight weight="bold" className="size-4" />
        </SubmitButton>

        <Link
          href="/login"
          className="inline-flex h-9 w-full items-center justify-center rounded-lg border border-border-default bg-bg-surface px-4 text-xs font-medium text-text-secondary transition-colors hover:bg-bg-hover hover:text-text-primary"
        >
          Cancel and Back to Sign In
        </Link>
      </div>
    </form>
  )
}
