'use client'

import * as React from 'react'
import Link from 'next/link'
import { ArrowRight } from '@phosphor-icons/react'
import { Input } from '@/components/ui/input'
import {
  AuthAlertBanner,
  PasswordInput,
  SubmitButton,
} from '@/components/auth/auth-form-controls'

export function LoginForm({
  action,
}: {
  action: (formData: FormData) => void | Promise<void>
}) {
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [clientError, setClientError] = React.useState<string | null>(null)

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const trimmedEmail = email.trim()
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      e.preventDefault()
      setClientError('Please enter a valid studio email address.')
      return
    }
    if (!password) {
      e.preventDefault()
      setClientError('Please enter your password to sign in.')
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
          aria-invalid={Boolean(clientError && (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())))}
          required
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="password"
            className="text-xs font-medium text-text-secondary"
          >
            Password
          </label>
          <Link
            href="/forgot-password"
            className="text-xs font-medium text-accent-400 hover:text-accent-300 transition-colors focus-visible:outline-none focus-visible:underline"
          >
            Forgot password?
          </Link>
        </div>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value)
            if (clientError) setClientError(null)
          }}
          placeholder="Enter your password"
          aria-invalid={Boolean(clientError && !password)}
          required
        />
      </div>

      <div className="pt-2">
        <SubmitButton pendingLabel="Signing in...">
          <span>Sign In</span>
          <ArrowRight weight="bold" className="size-4" />
        </SubmitButton>
      </div>

      <div className="border-t border-border-subtle pt-4 text-center text-xs text-text-muted">
        Artist or band client?{' '}
        <Link
          href="/register"
          className="font-semibold text-accent-400 hover:text-accent-300 transition-colors"
        >
          Register for Client Portal →
        </Link>
      </div>
    </form>
  )
}
