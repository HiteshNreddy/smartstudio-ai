import Link from 'next/link'
import { Suspense } from 'react'
import { LockKey, Warning } from '@phosphor-icons/react/dist/ssr'
import { AuthCompactShell } from '@/components/auth/auth-shell'
import { AuthAlertBanner } from '@/components/auth/auth-form-controls'
import { ResetPasswordForm } from '@/components/auth/reset-password-form'
import { Skeleton } from '@/components/ui/skeleton'
import { getAuthenticatedUser } from '@/lib/supabase/auth'
import { resetPasswordAction } from './actions'

interface ResetPasswordPageProps {
  searchParams: Promise<{ error?: string; message?: string }>
}

async function FeedbackBanner({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string }>
}) {
  const params = await searchParams
  const error = params?.error
  const message = params?.message

  if (!error && !message) {
    return null
  }

  return (
    <>
      {error && <AuthAlertBanner variant="error" message={error} />}
      {message && <AuthAlertBanner variant="info" message={message} />}
    </>
  )
}

export const metadata = {
  title: 'Reset Password — SmartStudio AI',
  description: 'Set a new password for your SmartStudio account.',
}

function ResetPasswordSkeleton() {
  return (
    <div className="space-y-5">
      <div className="space-y-2 text-center">
        <Skeleton className="mx-auto h-5 w-44" />
        <Skeleton className="mx-auto h-3.5 w-64" />
      </div>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-9 w-full" />
        </div>
        <div className="space-y-1.5">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-9 w-full" />
        </div>
        <div className="space-y-2.5 pt-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      </div>
    </div>
  )
}

async function ResetPasswordContent({ searchParams }: ResetPasswordPageProps) {
  const user = await getAuthenticatedUser()

  if (!user) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl border border-accent-600/30 bg-accent-600/12 text-accent-400">
          <Warning weight="duotone" className="size-6" />
        </div>
        <h1 className="text-lg font-semibold tracking-tight text-text-primary">
          Reset Link Expired or Invalid
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-text-secondary">
          This password recovery session is invalid, expired, or has already been used. Please request a new link to reset your password.
        </p>

        <Suspense fallback={null}>
          <div className="mt-4 text-left">
            <FeedbackBanner searchParams={searchParams} />
          </div>
        </Suspense>

        <div className="mt-6 flex flex-col gap-2.5">
          <Link
            href="/forgot-password"
            className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-accent-600 px-4 text-xs font-semibold text-bg-primary transition-colors hover:bg-accent-300"
          >
            Request New Reset Link
          </Link>
          <Link
            href="/login"
            className="inline-flex h-9 w-full items-center justify-center rounded-lg border border-border-default bg-bg-surface px-4 text-xs font-medium text-text-secondary transition-colors hover:bg-bg-hover hover:text-text-primary"
          >
            Return to Sign In
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-6 flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-accent-600/30 bg-accent-600/12 text-accent-400">
          <LockKey weight="duotone" className="size-5" />
        </div>
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-text-primary">
            Set New Password
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-text-secondary">
            Choose a secure password (8+ characters) for{' '}
            <span className="font-mono text-text-primary">{user.email}</span>.
          </p>
        </div>
      </div>

      <Suspense fallback={null}>
        <FeedbackBanner searchParams={searchParams} />
      </Suspense>

      <ResetPasswordForm action={resetPasswordAction} />
    </div>
  )
}

export default function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  return (
    <AuthCompactShell>
      <Suspense fallback={<ResetPasswordSkeleton />}>
        <ResetPasswordContent searchParams={searchParams} />
      </Suspense>
    </AuthCompactShell>
  )
}
