import { Suspense } from 'react'
import { UserPlus } from '@phosphor-icons/react/dist/ssr'
import { AuthSplitShell } from '@/components/auth/auth-shell'
import { AuthAlertBanner } from '@/components/auth/auth-form-controls'
import { RegisterForm } from '@/components/auth/register-form'
import { registerCustomer } from './actions'

export const metadata = {
  title: 'Artist & Client Registration — SmartStudio AI',
  description:
    'Register for private studio access, booking requests, and project tracking.',
}

interface RegisterPageProps {
  searchParams: Promise<{ error?: string; message?: string }>
}

async function RegisterFeedback({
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

export default function RegisterPage({ searchParams }: RegisterPageProps) {
  return (
    <AuthSplitShell
      cardMaxWidth="lg"
      eyebrow="ARTIST CLIENT PORTAL"
      headline="Track your sessions, stems, and masters cleanly."
      subheadline="Submit an artist access request to connect with Muzico Studios for session scheduling, project progress, and billing transparency."
      highlights={[
        {
          label: 'Studio Approval Workflow',
          detail: 'Accounts remain scoped as artist applicants until verified by a Studio Owner or Admin.',
        },
        {
          label: 'Session Requests & History',
          detail: 'Request recording rooms and view confirmed calendar timings in one portal.',
        },
        {
          label: 'Private Deliverables & Billing',
          detail: 'Inspect project milestones and session invoices in INR with strict tenant isolation.',
        },
      ]}
    >
      <div className="mb-6 flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-accent-600/30 bg-accent-600/12 text-accent-400">
          <UserPlus weight="duotone" className="size-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Artist Client Registration
          </h1>
          <p className="mt-1 text-xs text-text-secondary">
            Create an artist portal request for Muzico Studios booking and delivery.
          </p>
        </div>
      </div>

      <Suspense fallback={null}>
        <RegisterFeedback searchParams={searchParams} />
      </Suspense>

      <RegisterForm action={registerCustomer} />
    </AuthSplitShell>
  )
}
