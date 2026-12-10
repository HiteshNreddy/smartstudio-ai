import { WarningCircle } from '@phosphor-icons/react/dist/ssr'
import { PageHeader } from '@/components/shared/page-header'
import { Card, CardContent } from '@/components/ui/card'
import { isSupabaseConfigured, requireStaffWorkspace } from '@/lib/supabase/auth'
import type { Database } from '@/lib/supabase/database.types'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { isRazorpayConfigured } from '@/lib/billing/razorpay'
import { isResendConfigured } from '@/lib/communications/resend'
import { isWhatsAppCloudConfigured } from '@/lib/communications/whatsapp'
import SettingsClientView, {
  type IntegrationItem,
  type StaffMemberItem,
} from './settings-client-view'

type RoomRow = Database['public']['Tables']['rooms']['Row']
type AuditLogRow = Database['public']['Tables']['audit_logs']['Row']

export const metadata = {
  title: 'Settings — SmartStudio AI',
  description: 'Application settings, studio configuration, staff directory, and audit logs.',
}

export default async function SettingsPage() {
  const configured = isSupabaseConfigured()

  if (!configured) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Studio Settings"
          description="Organization configuration, studio spaces, and connected services."
        />
        <Card className="border-status-warning/40 bg-status-warning/10">
          <CardContent className="flex items-start gap-3 p-5">
            <WarningCircle weight="fill" className="mt-0.5 size-5 shrink-0 text-status-warning" />
            <div>
              <h2 className="text-sm font-semibold text-status-warning">
                Supabase Environment Unconfigured
              </h2>
              <p className="mt-1 text-xs text-text-secondary">
                Settings require an active database connection. Supply valid keys in{' '}
                <code className="font-mono text-accent-400">.env.local</code> to manage your studio
                profile and rooms.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  const { user, activeStudio } = await requireStaffWorkspace()
  const studioId = activeStudio.studio.id
  const isOwner = activeStudio.role === 'owner'
  const supabase = await createServerSupabaseClient()

  const [studioRes, roomsRes, membershipsRes, auditRes] = await Promise.all([
    supabase
      .from('studios')
      .select('id, name, slug, timezone, opening_hour, closing_hour')
      .eq('id', studioId)
      .single(),
    supabase.from('rooms').select('*').eq('studio_id', studioId).order('name'),
    supabase
      .from('studio_memberships')
      .select('id, user_id, role, created_at')
      .eq('studio_id', studioId)
      .in('role', ['owner', 'admin', 'engineer'])
      .order('created_at', { ascending: true }),
    isOwner
      ? supabase
          .from('audit_logs')
          .select('*')
          .eq('studio_id', studioId)
          .order('created_at', { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [] }),
  ])

  const memberships = membershipsRes.data || []
  const userIds = memberships.map((m) => m.user_id)
  const { data: profiles } =
    userIds.length > 0
      ? await supabase.from('profiles').select('id, full_name').in('id', userIds)
      : { data: [] }

  const profileNameById = new Map((profiles || []).map((p) => [p.id, p.full_name]))
  const staffMembers: StaffMemberItem[] = memberships.map((m) => ({
    id: m.id,
    user_id: m.user_id,
    role: m.role,
    created_at: m.created_at,
    full_name: profileNameById.get(m.user_id) ?? null,
  }))

  const geminiConfigured = Boolean(
    process.env.GEMINI_API_KEY?.trim() && !process.env.GEMINI_API_KEY.includes('your-')
  )
  const resendConfigured = isResendConfigured()
  const whatsappConfigured = isWhatsAppCloudConfigured()
  const razorpayConfigured = isRazorpayConfigured()

  const integrations: IntegrationItem[] = [
    {
      name: 'Supabase PostgreSQL',
      status: 'Connected',
      connected: true,
      description: 'Primary relational database with tenant isolation and row-level security.',
    },
    {
      name: 'Gemini AI (Artist CRM)',
      status: geminiConfigured ? 'Connected' : 'Not Configured',
      connected: geminiConfigured,
      description: 'Server-side AI Artist Insights, follow-up drafts, and CRM recommendations.',
    },
    {
      name: 'Resend Email Delivery',
      status: resendConfigured ? 'Connected' : 'Not Configured',
      connected: resendConfigured,
      description:
        resendConfigured
          ? 'Human-approved artist follow-up emails active.'
          : 'Requires RESEND_API_KEY and RESEND_FROM_EMAIL in server environment.',
    },
    {
      name: 'WhatsApp Business Cloud API',
      status: whatsappConfigured ? 'Connected' : 'Fallback Only',
      connected: whatsappConfigured,
      description: whatsappConfigured
        ? 'Direct Meta WhatsApp Cloud delivery active.'
        : 'Requires WHATSAPP_CLOUD_ACCESS_TOKEN & WHATSAPP_PHONE_NUMBER_ID; manual WhatsApp Web fallback available.',
    },
    {
      name: 'Razorpay Invoicing',
      status: razorpayConfigured ? 'Connected' : 'Not Configured',
      connected: razorpayConfigured,
      description: razorpayConfigured
        ? 'Server-side order creation and HMAC signature verification active.'
        : 'Requires RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server environment.',
    },
  ]

  const studioData = studioRes.data ?? {
    id: activeStudio.studio.id,
    name: activeStudio.studio.name,
    slug: activeStudio.studio.slug,
    timezone: 'Asia/Kolkata',
    opening_hour: 8,
    closing_hour: 23,
  }

  return (
    <SettingsClientView
      studio={studioData}
      userEmail={user.email ?? 'No email provided'}
      currentUserId={user.id}
      userRole={activeStudio.role}
      rooms={(roomsRes.data as RoomRow[]) || []}
      staffMembers={staffMembers}
      auditLogs={(auditRes.data as AuditLogRow[]) || []}
      integrations={integrations}
    />
  )
}
