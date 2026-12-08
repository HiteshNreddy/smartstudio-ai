'use client'

import { useActionState, useState } from 'react'
import { ArrowRight, CheckCircle, SpinnerGap } from '@phosphor-icons/react'
import { AuthAlertBanner } from '@/components/auth/auth-form-controls'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createStudioAction, type CreateStudioState } from './actions'

const initialState: CreateStudioState = {}

export default function OnboardingForm() {
  const [state, formAction, isPending] = useActionState(createStudioAction, initialState)
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [isSlugCustomized, setIsSlugCustomized] = useState(false)

  const handleNameChange = (val: string) => {
    setName(val)
    if (!isSlugCustomized) {
      const generated = val
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
      setSlug(generated)
    }
  }

  const handleSlugChange = (val: string) => {
    setIsSlugCustomized(true)
    setSlug(val.toLowerCase().replace(/[^a-z0-9-]/g, ''))
  }

  return (
    <form action={formAction} className="space-y-5">
      {/* Guided Setup Progress */}
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-border-subtle bg-bg-surface/60 p-2.5 text-[11px]">
        <div className="flex items-center gap-2 text-status-success">
          <CheckCircle weight="fill" className="size-4 shrink-0" />
          <span className="font-medium">01. Account Verified</span>
        </div>
        <div className="flex items-center gap-2 text-accent-400">
          <span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-accent-500 font-mono text-[9px] font-bold">
            2
          </span>
          <span className="font-semibold">02. Studio Workspace</span>
        </div>
      </div>

      {state.error && <AuthAlertBanner variant="error" message={state.error} />}

      <div className="space-y-1.5">
        <label
          htmlFor="name"
          className="block text-xs font-medium text-text-secondary"
        >
          Studio Name <span className="text-status-error">*</span>
        </label>
        <Input
          id="name"
          name="name"
          type="text"
          required
          value={name}
          onChange={(e) => handleNameChange(e.target.value)}
          placeholder="e.g. Muzico Studios Bengaluru"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="slug"
          className="block text-xs font-medium text-text-secondary"
        >
          Studio Slug <span className="text-status-error">*</span>
        </label>
        <div className="flex h-9 items-center overflow-hidden rounded-lg border border-border-default bg-bg-surface transition-colors focus-within:border-accent-500 focus-within:ring-2 focus-within:ring-accent-500/20">
          <span className="flex h-full items-center border-r border-border-default bg-bg-secondary px-3 font-mono text-[11px] text-text-muted">
            smartstudio.ai/
          </span>
          <input
            id="slug"
            name="slug"
            type="text"
            required
            value={slug}
            onChange={(e) => handleSlugChange(e.target.value)}
            placeholder="muzico-studios"
            className="h-full flex-1 bg-transparent px-3 font-mono text-xs text-text-primary placeholder:text-text-muted focus:outline-none"
          />
        </div>
        <p className="font-mono text-[11px] text-text-muted">
          3+ lowercase letters, numbers, or hyphens for tenant identification.
        </p>
      </div>

      <div className="pt-2">
        <Button
          type="submit"
          size="lg"
          disabled={isPending || !name.trim()}
          className="w-full"
        >
          {isPending ? (
            <>
              <SpinnerGap weight="bold" className="size-4 animate-spin" />
              <span>Creating Studio...</span>
            </>
          ) : (
            <>
              <span>Create Studio &amp; Enter Dashboard</span>
              <ArrowRight weight="bold" className="size-4" />
            </>
          )}
        </Button>
      </div>
    </form>
  )
}
