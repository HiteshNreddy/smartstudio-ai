import { Suspense } from 'react'
import { AuthSplitShell } from '@/components/auth/auth-shell'
import { AuthAlertBanner } from '@/components/auth/auth-form-controls'
import { LoginForm } from '@/components/auth/login-form'
import { login } from './actions'

export const metadata = {
  title: 'Sign In — SmartStudio AI',
  description: 'Sign in to manage Muzico Studios sessions, artists, and productions.',
}

interface LoginPageProps {
  searchParams: Promise<{ error?: string; message?: string }>
}

async function LoginFeedback({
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
      {error && (
        <AuthAlertBanner
          variant="error"
          message={
            error === 'true'
              ? 'Authentication failed. Please verify your credentials.'
              : error
          }
        />
      )}
      {message && <AuthAlertBanner variant="info" message={message} />}
    </>
  )
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <AuthSplitShell
      eyebrow="MUZICO STUDIOS · BENGALURU"
      headline="Acoustic precision meets modern studio operations."
      subheadline="Manage tracking rooms, session calendars, grounded AI artist intelligence, and client deliverables from one dedicated console."
    >
      <div className="mb-6 space-y-1.5">
        <span className="font-mono text-[10px] uppercase tracking-widest text-accent-400">
          Studio Access
        </span>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-text-primary">
          Sign in to SmartStudio AI
        </h1>
        <p className="text-xs text-text-secondary">
          Enter your studio credentials to access your workspace.
        </p>
      </div>

      <Suspense fallback={null}>
        <LoginFeedback searchParams={searchParams} />
      </Suspense>

      <LoginForm action={login} />
    </AuthSplitShell>
  )
}
