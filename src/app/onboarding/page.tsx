import { redirect } from 'next/navigation'
import { Buildings, Warning } from '@phosphor-icons/react/dist/ssr'
import { AuthCompactShell } from '@/components/auth/auth-shell'
import {
  isSupabaseConfigured,
  resolveUserWorkspaceContext,
} from '@/lib/supabase/auth'
import OnboardingForm from './onboarding-form'

export const metadata = {
  title: 'Setup Studio — SmartStudio AI',
  description: 'Create your music studio workspace to get started.',
}

export default async function OnboardingPage() {
  const configured = isSupabaseConfigured()

  if (!configured) {
    return (
      <AuthCompactShell maxWidth="lg">
        <div className="mb-4 flex size-12 items-center justify-center rounded-xl border border-status-warning/35 bg-status-warning/10 text-status-warning">
          <Warning weight="duotone" className="size-6" />
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-text-primary">
          Configuration Required
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-text-secondary">
          SmartStudio AI detected placeholder values in{' '}
          <code className="rounded bg-bg-surface px-1.5 py-0.5 font-mono text-accent-400">
            .env.local
          </code>
          .
        </p>
        <div className="mt-4 space-y-2 rounded-lg border border-border-subtle bg-bg-surface/70 p-4 text-xs text-text-muted">
          <p className="font-medium text-text-secondary">
            To connect your development database:
          </p>
          <ol className="list-inside list-decimal space-y-1">
            <li>
              Open your Supabase project dashboard (project:{' '}
              <span className="font-mono text-accent-400">smartstudio-ai-dev</span>)
            </li>
            <li>Navigate to Project Settings &rarr; API</li>
            <li>
              Replace the placeholder URL and anon key in{' '}
              <code className="font-mono text-text-primary">.env.local</code>
            </li>
            <li>Restart the dev server and refresh this page</li>
          </ol>
        </div>
      </AuthCompactShell>
    )
  }

  const { context } = await resolveUserWorkspaceContext()
  if (context.kind === 'unauthenticated') {
    redirect('/login')
  }
  if (context.kind === 'customer') {
    redirect('/customer')
  }
  if (context.kind === 'staff') {
    redirect('/')
  }

  return (
    <AuthCompactShell maxWidth="lg">
      <div className="mb-6 flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-accent-600/30 bg-accent-600/12 text-accent-400">
          <Buildings weight="duotone" className="size-5" />
        </div>
        <div>
          <span className="font-mono text-[10px] uppercase tracking-widest text-accent-400">
            Workspace Initialization
          </span>
          <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-text-primary">
            Create Your Studio
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-text-secondary">
            Set up your studio workspace. You will be assigned as the founding Owner.
          </p>
        </div>
      </div>

      <OnboardingForm />
    </AuthCompactShell>
  )
}
