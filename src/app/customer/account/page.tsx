import { SignOut, UserCircle } from '@phosphor-icons/react/dist/ssr'
import { PageHeader } from '@/components/shared/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { loadCustomerPortalContext } from '@/lib/customer/portal-data'
import { signOut } from '@/app/login/actions'

export const metadata = {
  title: 'Account & Access — Client Portal',
  description: 'Artist profile information, studio access status, and session security.',
}

export default async function CustomerAccountPage() {
  const ctx = await loadCustomerPortalContext()

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account & Studio Access"
        description="Your artist profile details and studio portal verification status."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-border-subtle pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCircle weight="duotone" className="size-4 text-accent-400" />
              Artist Profile
            </CardTitle>
            <CardDescription>Contact and stage profile linked to {ctx.studioName}.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-5 text-xs">
            <div className="flex justify-between border-b border-border-subtle pb-2">
              <span className="text-text-muted">Stage Name</span>
              <span className="font-semibold text-text-primary">
                {ctx.artist?.name || ctx.accessRequest?.requested_artist_name || 'Pending Link'}
              </span>
            </div>
            <div className="flex justify-between border-b border-border-subtle pb-2">
              <span className="text-text-muted">Genre</span>
              <span className="text-text-secondary">
                {ctx.artist?.genre || ctx.accessRequest?.genre || 'Not specified'}
              </span>
            </div>
            <div className="flex justify-between border-b border-border-subtle pb-2">
              <span className="text-text-muted">Account Email</span>
              <span className="font-mono text-text-primary">{ctx.userEmail}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Phone</span>
              <span className="font-mono text-text-secondary">
                {ctx.artist?.phone || ctx.accessRequest?.phone || 'Not specified'}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border-subtle pb-4">
            <CardTitle className="text-base">Studio Access Status</CardTitle>
            <CardDescription>Managed by {ctx.studioName} administration.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-text-muted">Portal Verification</span>
              <Badge
                variant={
                  ctx.accessState === 'approved'
                    ? 'success'
                    : ctx.accessState === 'pending'
                      ? 'warning'
                      : 'destructive'
                }
                className="uppercase tracking-wider text-[10px]"
              >
                {ctx.accessState}
              </Badge>
            </div>
            <p className="text-text-secondary">
              {ctx.accessState === 'approved'
                ? 'Your account is verified and authorized to request studio sessions, listen to deliverables, and view billing statements.'
                : ctx.accessState === 'pending'
                  ? 'Your registration is awaiting owner/admin verification.'
                  : 'Your studio portal access is currently restricted. Contact studio management for assistance.'}
            </p>
            <form action={signOut} className="pt-2">
              <Button type="submit" variant="outline" size="sm">
                <SignOut className="size-3.5" />
                Sign Out Securely
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
