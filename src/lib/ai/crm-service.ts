import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, UserRole } from '@/lib/supabase/database.types'
import {
  buildArtistCrmContext,
  buildArtistInsightsPrompt,
  buildCrmRecommendationsPrompt,
  buildFollowUpPrompt,
  buildStudioRecommendationsContext,
  validateArtistInsightsResponse,
  validateCrmRecommendationsResponse,
  validateFollowUpGrounding,
  validateFollowUpResponse,
  VALID_FOLLOW_UP_CHANNELS,
  VALID_FOLLOW_UP_TONES,
  type ArtistCrmBookingInput,
  type ArtistCrmInteractionInput,
  type ArtistCrmInvoiceInput,
  type ArtistCrmProjectInput,
  type ArtistInsightsResult,
  type CrmRecommendationsResult,
  type FollowUpChannel,
  type FollowUpMessageResult,
  type FollowUpRequestInput,
  type FollowUpTone,
} from './crm-schemas.ts'
import {
  AiProviderConfigError,
  AiProviderUpstreamError,
  AiResponseValidationError,
  generateGeminiJsonText,
  type AiErrorCode,
} from './gemini-client.ts'

export const STAFF_CRM_ROLES: readonly UserRole[] = ['owner', 'admin', 'engineer']
export const BILLING_CRM_ROLES: readonly UserRole[] = ['owner', 'admin']

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// In-flight single-flight deduplication prevents duplicate simultaneous AI requests
// for the exact same (operation, studio, user, artist, request parameters).
const inFlightOperations = new Map<string, Promise<unknown>>()

export function runSingleFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlightOperations.get(key)
  if (existing) {
    return existing as Promise<T>
  }

  const promise = fn().finally(() => {
    inFlightOperations.delete(key)
  })
  inFlightOperations.set(key, promise)
  return promise
}

export class CrmHttpError extends Error {
  public readonly status: number
  public readonly errorCode: AiErrorCode | 'CRM_ERROR'
  public readonly retryable: boolean

  constructor(
    message: string,
    status: number,
    errorCode: AiErrorCode | 'CRM_ERROR' = 'CRM_ERROR',
    retryable = false
  ) {
    super(message)
    this.name = 'CrmHttpError'
    this.status = status
    this.errorCode = errorCode
    this.retryable = retryable
  }
}

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim())
}

export function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    Boolean(error.message?.includes('artist_interactions') && error.message?.includes('does not exist'))
  )
}

export interface CrmServiceDeps {
  generateAiJson?: (prompt: string) => Promise<string>
  now?: () => Date
}

export interface StudioSessionContext {
  userId: string
  studioId: string
  studioName: string
  role: UserRole
}

async function verifyStudioStaffAndArtist(
  supabase: SupabaseClient<Database>,
  session: StudioSessionContext,
  artistId: string
) {
  if (!STAFF_CRM_ROLES.includes(session.role)) {
    throw new CrmHttpError('Forbidden: Only studio staff can access CRM AI insights.', 403)
  }

  if (!isValidUuid(artistId)) {
    throw new CrmHttpError('Invalid artist identifier format.', 400)
  }

  // Strictly scope artist lookup to BOTH artist.id and active studio_id
  const { data: artist, error: artistErr } = await supabase
    .from('artists')
    .select('id, studio_id, profile_id, name, genre, email, phone, status, created_at')
    .eq('id', artistId)
    .eq('studio_id', session.studioId)
    .single()

  if (artistErr || !artist) {
    throw new CrmHttpError('Artist not found in your active studio.', 404)
  }

  return artist
}

async function fetchArtistGroundedContext(
  supabase: SupabaseClient<Database>,
  session: StudioSessionContext,
  artistId: string,
  now: Date
) {
  const artist = await verifyStudioStaffAndArtist(supabase, session, artistId)
  const canViewInvoices = BILLING_CRM_ROLES.includes(session.role)

  const [bookingsRes, projectsRes, invoicesRes, interactionsRes] = await Promise.all([
    supabase
      .from('bookings')
      .select('id, start_time, end_time, status, notes, rooms(name)')
      .eq('studio_id', session.studioId)
      .eq('artist_id', artist.id)
      .order('start_time', { ascending: false })
      .limit(25),
    supabase
      .from('projects')
      .select('id, title, type, progress, tracks, deadline, status')
      .eq('studio_id', session.studioId)
      .eq('artist_id', artist.id)
      .order('created_at', { ascending: false })
      .limit(20),
    canViewInvoices
      ? supabase
          .from('invoices')
          .select('id, amount, status, due_date, created_at')
          .eq('studio_id', session.studioId)
          .eq('artist_id', artist.id)
          .order('created_at', { ascending: false })
          .limit(25)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from('artist_interactions')
      .select('id, interaction_type, notes, follow_up_date, created_at')
      .eq('studio_id', session.studioId)
      .eq('artist_id', artist.id)
      .order('created_at', { ascending: false })
      .limit(25),
  ])

  const bookings: ArtistCrmBookingInput[] = ((bookingsRes.data as Array<{
    id: string
    start_time: string
    end_time: string
    status: ArtistCrmBookingInput['status']
    notes: string | null
    rooms?: { name?: string | null } | null
  }>) || []).map((b) => ({
    id: b.id,
    start_time: b.start_time,
    end_time: b.end_time,
    status: b.status,
    notes: b.notes,
    room_name: b.rooms?.name ?? null,
  }))

  const projects: ArtistCrmProjectInput[] = (projectsRes.data as ArtistCrmProjectInput[]) || []
  const invoices: ArtistCrmInvoiceInput[] = (invoicesRes.data as ArtistCrmInvoiceInput[]) || []

  const interactionsAvailable = !isMissingTableError(interactionsRes.error)
  const interactions: ArtistCrmInteractionInput[] = interactionsAvailable
    ? ((interactionsRes.data as ArtistCrmInteractionInput[]) || [])
    : []

  const crmContext = buildArtistCrmContext({
    studioName: session.studioName,
    artist,
    bookings,
    projects,
    invoices,
    canViewInvoices,
    interactions,
    interactionsAvailable,
    now,
  })

  return { artist, crmContext }
}

function mapAiErrorToHttp(err: unknown): CrmHttpError {
  if (err instanceof CrmHttpError) return err
  if (err instanceof AiProviderConfigError) {
    return new CrmHttpError(err.message, 503, err.errorCode, false)
  }
  if (err instanceof AiProviderUpstreamError) {
    return new CrmHttpError(err.message, err.statusCode, err.errorCode, err.retryable)
  }
  if (err instanceof AiResponseValidationError) {
    return new CrmHttpError(err.message, 502, err.errorCode, true)
  }
  const msg = err instanceof Error ? err.message : ''
  if (msg.startsWith('Invalid AI response:')) {
    return new CrmHttpError(
      'The AI service returned an unexpected response format. Please click Retry.',
      502,
      'INVALID_RESPONSE',
      true
    )
  }
  return new CrmHttpError(
    'Unable to generate AI output right now. Please wait a moment and try again.',
    503,
    'UPSTREAM_ERROR',
    true
  )
}

export async function generateArtistInsightsForStudio(
  supabase: SupabaseClient<Database>,
  session: StudioSessionContext,
  artistId: string,
  deps: CrmServiceDeps = {}
): Promise<ArtistInsightsResult> {
  const dedupeKey = `insights:${session.studioId}:${session.userId}:${artistId}`

  return runSingleFlight(dedupeKey, async () => {
    const now = deps.now ? deps.now() : new Date()
    const { crmContext } = await fetchArtistGroundedContext(supabase, session, artistId, now)
    const prompt = buildArtistInsightsPrompt(crmContext)
    const callAi =
      deps.generateAiJson ?? ((p: string) => generateGeminiJsonText({ prompt: p, temperature: 0.2 }))

    try {
      const rawResponse = await callAi(prompt)
      return validateArtistInsightsResponse(rawResponse, now.toISOString())
    } catch (err: unknown) {
      throw mapAiErrorToHttp(err)
    }
  })
}

export async function generateArtistFollowUpForStudio(
  supabase: SupabaseClient<Database>,
  session: StudioSessionContext,
  artistId: string,
  rawInput: {
    purpose?: unknown
    context?: unknown
    tone?: unknown
    channel?: unknown
  },
  deps: CrmServiceDeps = {}
): Promise<FollowUpMessageResult> {
  const purpose = typeof rawInput.purpose === 'string' ? rawInput.purpose.trim() : ''
  const context = typeof rawInput.context === 'string' ? rawInput.context.trim() : ''
  const tone = rawInput.tone as FollowUpTone
  const channel = rawInput.channel as FollowUpChannel

  if (!purpose || purpose.length < 2 || purpose.length > 200) {
    throw new CrmHttpError('Communication purpose must be between 2 and 200 characters.', 400)
  }
  if (context.length > 1000) {
    throw new CrmHttpError('Additional context must be under 1000 characters.', 400)
  }
  if (!VALID_FOLLOW_UP_TONES.includes(tone)) {
    throw new CrmHttpError('Tone must be Professional, Friendly, or Persuasive.', 400)
  }
  if (!VALID_FOLLOW_UP_CHANNELS.includes(channel)) {
    throw new CrmHttpError('Channel must be WhatsApp or Email.', 400)
  }

  const dedupeKey = `follow-up:${session.studioId}:${session.userId}:${artistId}:${channel}:${tone}:${purpose}:${context}`

  return runSingleFlight(dedupeKey, async () => {
    const now = deps.now ? deps.now() : new Date()
    const { crmContext } = await fetchArtistGroundedContext(supabase, session, artistId, now)
    const input: FollowUpRequestInput = { purpose, context, tone, channel }
    const callAi =
      deps.generateAiJson ??
      ((p: string) => generateGeminiJsonText({ prompt: p, temperature: 0.35 }))

    try {
      const prompt = buildFollowUpPrompt(crmContext, input)
      const rawResponse = await callAi(prompt)
      let draft = validateFollowUpResponse(rawResponse, channel, tone, now.toISOString())
      let grounding = validateFollowUpGrounding(draft, crmContext)

      if (!grounding.valid) {
        // Perform 1 corrective pass with explicit grounding violation feedback
        const correctivePrompt = buildFollowUpPrompt(crmContext, input, grounding.violations)
        const correctedRaw = await callAi(correctivePrompt)
        draft = validateFollowUpResponse(correctedRaw, channel, tone, now.toISOString())
        grounding = validateFollowUpGrounding(draft, crmContext)

        if (!grounding.valid) {
          throw new CrmHttpError(
            'Unable to draft a message grounded strictly in verified CRM records. Please click Retry or clarify your context.',
            502,
            'INVALID_RESPONSE',
            true
          )
        }
      }

      return draft
    } catch (err: unknown) {
      throw mapAiErrorToHttp(err)
    }
  })
}

export async function generateStudioRecommendationsForStudio(
  supabase: SupabaseClient<Database>,
  session: StudioSessionContext,
  deps: CrmServiceDeps = {}
): Promise<CrmRecommendationsResult> {
  if (!STAFF_CRM_ROLES.includes(session.role)) {
    throw new CrmHttpError('Forbidden: Only studio staff can generate CRM recommendations.', 403)
  }

  const dedupeKey = `recommendations:${session.studioId}:${session.userId}`

  return runSingleFlight(dedupeKey, async () => {
    const now = deps.now ? deps.now() : new Date()
    const canViewInvoices = BILLING_CRM_ROLES.includes(session.role)

    const [artistsRes, bookingsRes, projectsRes, invoicesRes, interactionsRes, requestsRes] =
      await Promise.all([
        supabase
          .from('artists')
          .select('id, name, genre, email, phone, status, profile_id')
          .eq('studio_id', session.studioId)
          .order('updated_at', { ascending: false })
          .limit(35),
        supabase
          .from('bookings')
          .select('artist_id, start_time, status')
          .eq('studio_id', session.studioId)
          .order('start_time', { ascending: false })
          .limit(200),
        supabase
          .from('projects')
          .select('artist_id, title, type, status, progress, deadline')
          .eq('studio_id', session.studioId)
          .order('updated_at', { ascending: false })
          .limit(150),
        canViewInvoices
          ? supabase
              .from('invoices')
              .select('artist_id, amount, status, due_date')
              .eq('studio_id', session.studioId)
              .order('created_at', { ascending: false })
              .limit(150)
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from('artist_interactions')
          .select('artist_id, follow_up_date, created_at')
          .eq('studio_id', session.studioId)
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('studio_access_requests')
          .select('artist_id, requested_artist_name, status')
          .eq('studio_id', session.studioId)
          .eq('status', 'pending'),
      ])

    const artists =
      (artistsRes.data as Array<{
        id: string
        name: string
        genre: string | null
        email: string | null
        phone: string | null
        status: string | null
        profile_id: string | null
      }>) || []

    if (artists.length === 0) {
      return {
        studioSummary: 'No artists are currently registered in this studio CRM.',
        recommendations: [],
        insufficientDataNotes: [
          'Add artists to the studio roster before generating AI recommendations.',
        ],
        generatedAt: now.toISOString(),
      }
    }

    const interactionsAvailable = !isMissingTableError(interactionsRes.error)
    const snapshot = buildStudioRecommendationsContext({
      studioName: session.studioName,
      canViewInvoices,
      interactionsAvailable,
      artists,
      bookings:
        (bookingsRes.data as Array<{
          artist_id: string
          start_time: string
          status: ArtistCrmBookingInput['status']
        }>) || [],
      projects:
        (projectsRes.data as Array<{
          artist_id: string
          title: string
          type: string | null
          status: ArtistCrmProjectInput['status']
          progress: number | null
          deadline: string | null
        }>) || [],
      invoices:
        (invoicesRes.data as Array<{
          artist_id: string
          amount: number
          status: ArtistCrmInvoiceInput['status']
          due_date: string | null
        }>) || [],
      interactions: interactionsAvailable
        ? ((interactionsRes.data as Array<{
            artist_id: string
            follow_up_date: string | null
            created_at: string
          }>) || [])
        : [],
      accessRequests:
        (requestsRes.data as Array<{
          artist_id: string | null
          requested_artist_name: string
          status: string
        }>) || [],
      now,
    })

    const prompt = buildCrmRecommendationsPrompt(snapshot)
    const callAi =
      deps.generateAiJson ??
      ((p: string) => generateGeminiJsonText({ prompt: p, temperature: 0.25 }))

    try {
      const rawResponse = await callAi(prompt)
      return validateCrmRecommendationsResponse(
        rawResponse,
        artists.map((a) => ({ id: a.id, name: a.name })),
        now.toISOString()
      )
    } catch (err: unknown) {
      throw mapAiErrorToHttp(err)
    }
  })
}
