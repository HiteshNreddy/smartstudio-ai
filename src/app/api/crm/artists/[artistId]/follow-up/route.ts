import { NextResponse, type NextRequest } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { getActiveStudio, getAuthenticatedUser, isSupabaseConfigured } from '@/lib/supabase/auth'
import { CrmHttpError, generateArtistFollowUpForStudio } from '@/lib/ai/crm-service'

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ artistId: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase environment is not configured.', errorCode: 'MISSING_CONFIG', retryable: false },
      { status: 503 }
    )
  }

  try {
    const user = await getAuthenticatedUser()
    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized: Authentication required.', errorCode: 'CRM_ERROR', retryable: false },
        { status: 401 }
      )
    }

    const activeStudio = await getActiveStudio()
    if (!activeStudio) {
      return NextResponse.json(
        { error: 'Forbidden: No active studio membership found.', errorCode: 'CRM_ERROR', retryable: false },
        { status: 403 }
      )
    }

    let body: Record<string, unknown> = {}
    try {
      body = (await request.json()) as Record<string, unknown>
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body.', errorCode: 'MALFORMED_REQUEST', retryable: false },
        { status: 400 }
      )
    }

    const { artistId } = await context.params
    const supabase = await createServerSupabaseClient()

    const draft = await generateArtistFollowUpForStudio(
      supabase,
      {
        userId: user.id,
        studioId: activeStudio.studio.id,
        studioName: activeStudio.studio.name,
        role: activeStudio.role,
      },
      artistId,
      {
        purpose: body.purpose,
        context: body.context,
        tone: body.tone,
        channel: body.channel,
      }
    )

    return NextResponse.json({ draft }, { status: 200 })
  } catch (err: unknown) {
    if (err instanceof CrmHttpError) {
      return NextResponse.json(
        { error: err.message, errorCode: err.errorCode, retryable: err.retryable },
        { status: err.status }
      )
    }
    return NextResponse.json(
      {
        error: 'Unable to generate follow-up message right now. Please try again.',
        errorCode: 'UPSTREAM_ERROR',
        retryable: true,
      },
      { status: 503 }
    )
  }
}
