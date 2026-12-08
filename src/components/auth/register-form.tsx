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

export function RegisterForm({
  action,
}: {
  action: (formData: FormData) => void | Promise<void>
}) {
  const [fullName, setFullName] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [clientError, setClientError] = React.useState<string | null>(null)

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (!fullName.trim()) {
      e.preventDefault()
      setClientError('Full legal name is required for studio portal verification.')
      return
    }
    const trimmedEmail = email.trim()
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      e.preventDefault()
      setClientError('Please enter a valid email address.')
      return
    }
    if (password.length < 6) {
      e.preventDefault()
      setClientError('Password must be at least 6 characters.')
      return
    }
    setClientError(null)
  }

  return (
    <form action={action} onSubmit={handleSubmit} noValidate className="space-y-4">
      {clientError && <AuthAlertBanner variant="error" message={clientError} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor="fullName"
            className="block text-xs font-medium text-text-secondary"
          >
            Full Legal Name <span className="text-status-error">*</span>
          </label>
          <Input
            id="fullName"
            name="fullName"
            type="text"
            autoComplete="name"
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value)
              if (clientError) setClientError(null)
            }}
            placeholder="Rohan Mehra"
            aria-invalid={Boolean(clientError && !fullName.trim())}
            required
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="stageName"
            className="block text-xs font-medium text-text-secondary"
          >
            Artist / Band Name
          </label>
          <Input
            id="stageName"
            name="stageName"
            type="text"
            placeholder="Rohan & The Beats"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="email"
          className="block text-xs font-medium text-text-secondary"
        >
          Email Address <span className="text-status-error">*</span>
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
          placeholder="rohan@example.com"
          aria-invalid={Boolean(clientError && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))}
          required
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="password"
          className="block text-xs font-medium text-text-secondary"
        >
          Password <span className="text-status-error">*</span>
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
          minLength={6}
          placeholder="Minimum 6 characters"
          aria-invalid={Boolean(clientError && password.length < 6)}
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor="genre"
            className="block text-xs font-medium text-text-secondary"
          >
            Musical Genre
          </label>
          <Input
            id="genre"
            name="genre"
            type="text"
            placeholder="Indie Pop / Rock / Electronic"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="phone"
            className="block text-xs font-medium text-text-secondary"
          >
            Phone / WhatsApp
          </label>
          <Input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            placeholder="+91 98765 43210"
          />
        </div>
      </div>

      <div className="pt-2">
        <SubmitButton pendingLabel="Submitting access request...">
          <span>Complete Artist Registration</span>
          <ArrowRight weight="bold" className="size-4" />
        </SubmitButton>
      </div>

      <div className="border-t border-border-subtle pt-4 text-center text-xs text-text-muted">
        Already have an account?{' '}
        <Link
          href="/login"
          className="font-semibold text-accent-400 hover:text-accent-300 transition-colors"
        >
          Sign in here →
        </Link>
      </div>
    </form>
  )
}
