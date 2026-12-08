import { Suspense } from 'react'
import { EnvelopeSimple } from '@phosphor-icons/react/dist/ssr'
import { AuthCompactShell } from '@/components/auth/auth-shell'
import { AuthAlertBanner } from '@/components/auth/auth-form-controls'
import { ForgotPasswordForm } from '@/components/auth/forgot-password-form'
import { requestPasswordResetAction } from './actions'

export const metadata = {
  title: 'Forgot Password — SmartStudio AI',
  description: 'Request a password reset link for your SmartStudio account.',
}

interface ForgotPasswordPageProps {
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

export default function ForgotPasswordPage({ searchParams }: ForgotPasswordPageProps) {
  return (
    <AuthCompactShell>
      <div className="mb-6 flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-accent-600/30 bg-accent-600/12 text-accent-400">
          <EnvelopeSimple weight="duotone" className="size-5" />
        </div>
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-text-primary">
            Reset your password
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-text-secondary">
            Enter your account email address to receive a secure password recovery link.
          </p>
        </div>
      </div>

      <Suspense fallback={null}>
        <FeedbackBanner searchParams={searchParams} />
      </Suspense>

      <ForgotPasswordForm action={requestPasswordResetAction} />
    </AuthCompactShell>
  )
}
