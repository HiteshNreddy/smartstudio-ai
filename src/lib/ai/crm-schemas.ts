import type {
  BookingStatus,
  InteractionType,
  InvoiceStatus,
  ProjectStatus,
} from '@/lib/supabase/database.types'

export type EngagementStatus =
  | 'Active'
  | 'Warm'
  | 'At Risk'
  | 'New Inquiry'
  | 'Inactive'
  | 'Insufficient Data'

export type ArtistRelationshipStage =
  | 'New Inquiry'
  | 'Upcoming Booking'
  | 'Active Project'
  | 'Inactive Artist'
  | 'Existing Artist'

export type FollowUpTone = 'Professional' | 'Friendly' | 'Persuasive'
export type FollowUpChannel = 'WhatsApp' | 'Email'
export type RecommendationPriority = 'Low' | 'Medium' | 'High'

export const VALID_ENGAGEMENT_STATUSES: readonly EngagementStatus[] = [
  'Active',
  'Warm',
  'At Risk',
  'New Inquiry',
  'Inactive',
  'Insufficient Data',
] as const

export const VALID_FOLLOW_UP_TONES: readonly FollowUpTone[] = [
  'Professional',
  'Friendly',
  'Persuasive',
] as const

export const VALID_FOLLOW_UP_CHANNELS: readonly FollowUpChannel[] = [
  'WhatsApp',
  'Email',
] as const

export const VALID_RECOMMENDATION_PRIORITIES: readonly RecommendationPriority[] = [
  'Low',
  'Medium',
  'High',
] as const

export interface ArtistCrmBookingInput {
  id: string
  start_time: string
  end_time: string
  status: BookingStatus
  notes: string | null
  room_name?: string | null
}

export interface ArtistCrmProjectInput {
  id: string
  title: string
  type: string | null
  progress: number | null
  tracks: number | null
  deadline: string | null
  status: ProjectStatus | null
}

export interface ArtistCrmInvoiceInput {
  id: string
  amount: number
  status: InvoiceStatus
  due_date: string | null
  created_at: string
}

export interface ArtistCrmInteractionInput {
  id: string
  interaction_type: InteractionType
  notes: string
  follow_up_date: string | null
  created_at: string
}

export interface ArtistCrmContext {
  referenceDateIso: string
  studioName: string
  artist: {
    id: string
    name: string
    genre: string | null
    status: string | null
    hasEmail: boolean
    hasPhone: boolean
    hasPortalAccount: boolean
    createdAt: string
  }
  bookingSummary: {
    totalBookings: number
    upcomingCount: number
    upcomingConfirmedCount: number
    upcomingPendingCount: number
    completedCount: number
    cancelledCount: number
    bookingsLast90Days: number
    lastBookingDate: string | null
    daysSinceLastBooking: number | null
    upcomingConfirmedBookings: Array<{
      date: string
      roomName: string | null
      notes: string | null
    }>
    recentBookings: Array<{
      date: string
      status: BookingStatus
      roomName: string | null
      notes: string | null
    }>
  }
  relationshipStage: ArtistRelationshipStage
  projectSummary: {
    totalProjects: number
    activeProjectsCount: number
    deliveredCount: number
    projects: Array<{
      title: string
      type: string | null
      status: ProjectStatus | null
      progress: number | null
      tracks: number | null
      deadline: string | null
    }>
  }
  invoiceSummary:
    | {
        access: 'restricted_by_role'
      }
    | {
        access: 'available'
        totalInvoices: number
        unpaidCount: number
        unpaidAmountInr: number
        paidCount: number
        paidAmountInr: number
        overdueUnpaidCount: number
      }
  interactionSummary: {
    available: boolean
    totalInteractions: number
    nextScheduledFollowUp: string | null
    recentInteractions: Array<{
      type: InteractionType
      date: string
      notes: string
      followUpDate: string | null
    }>
  }
  dataCompleteness: {
    hasBookings: boolean
    hasProjects: boolean
    hasInvoicesData: boolean
    hasInteractions: boolean
    missingAreas: string[]
  }
}

export interface ArtistInsightsResult {
  relationshipSummary: string
  engagementStatus: EngagementStatus
  engagementSummary: string
  importantObservations: string[]
  businessOpportunities: string[]
  recommendedNextActions: string[]
  retentionConcerns: string[]
  insufficientDataNotes: string[]
  generatedAt: string
}

export interface FollowUpRequestInput {
  purpose: string
  context?: string
  tone: FollowUpTone
  channel: FollowUpChannel
}

export interface FollowUpMessageResult {
  subject: string | null
  message: string
  channel: FollowUpChannel
  tone: FollowUpTone
  groundedNotes: string[]
  generatedAt: string
}

export interface CrmRecommendationItem {
  artistId: string
  artistName: string
  category: string
  reason: string
  supportingData: string
  suggestedAction: string
  priority: RecommendationPriority
}

export interface CrmRecommendationsResult {
  studioSummary: string
  recommendations: CrmRecommendationItem[]
  insufficientDataNotes: string[]
  generatedAt: string
}

export interface StudioRecommendationArtistSnapshot {
  artistId: string
  artistName: string
  genre: string | null
  status: string | null
  hasPortalAccount: boolean
  hasContactInfo: boolean
  totalBookings: number
  upcomingBookingsCount: number
  nextUpcomingBookingDate: string | null
  lastBookingDate: string | null
  daysSinceLastBooking: number | null
  activeProjects: Array<{
    title: string
    type: string | null
    status: ProjectStatus | null
    progress: number | null
    deadline: string | null
  }>
  deliveredProjectsCount: number
  invoiceAccess: 'available' | 'restricted_by_role'
  unpaidInvoicesCount: number
  unpaidInvoicesAmountInr: number
  overdueUnpaidCount: number
  totalInteractions: number
  lastInteractionDate: string | null
  nextFollowUpDate: string | null
  hasPendingAccessRequest: boolean
}

export interface StudioCrmRecommendationsContext {
  referenceDateIso: string
  studioName: string
  invoiceAccess: 'available' | 'restricted_by_role'
  interactionsAvailable: boolean
  totalArtists: number
  artists: StudioRecommendationArtistSnapshot[]
}

function diffDays(fromIso: string, toDate: Date): number {
  const from = new Date(fromIso)
  if (Number.isNaN(from.getTime())) return 0
  return Math.floor((toDate.getTime() - from.getTime()) / (1000 * 60 * 60 * 24))
}

function cleanSnippet(text: string | null | undefined, maxLen = 220): string | null {
  if (!text) return null
  const trimmed = text.trim()
  if (!trimmed) return null
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 3)}...` : trimmed
}

/**
 * Builds a privacy-minimized, strictly studio-scoped CRM context for a single artist.
 * Never includes credentials, tokens, or auth profile UUIDs.
 */
export function buildArtistCrmContext(params: {
  studioName: string
  artist: {
    id: string
    name: string
    genre: string | null
    email: string | null
    phone: string | null
    status: string | null
    profile_id: string | null
    created_at: string
  }
  bookings: ArtistCrmBookingInput[]
  projects: ArtistCrmProjectInput[]
  invoices: ArtistCrmInvoiceInput[]
  canViewInvoices: boolean
  interactions: ArtistCrmInteractionInput[]
  interactionsAvailable?: boolean
  now?: Date
}): ArtistCrmContext {
  const now = params.now ?? new Date()
  const nowIso = now.toISOString()
  const ninetyDaysAgoMs = now.getTime() - 90 * 24 * 60 * 60 * 1000

  const sortedBookings = [...params.bookings].sort(
    (a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime()
  )

  const upcomingBookings = sortedBookings.filter(
    (b) => b.status !== 'cancelled' && new Date(b.start_time).getTime() >= now.getTime()
  )
  const upcomingConfirmedBookings = upcomingBookings.filter(
    (b) => b.status === 'confirmed' || b.status === 'in_progress'
  )
  const upcomingPendingCount = upcomingBookings.filter((b) => b.status === 'pending').length
  const upcomingCount = upcomingBookings.length
  const upcomingConfirmedCount = upcomingConfirmedBookings.length
  const completedCount = sortedBookings.filter((b) => b.status === 'completed').length
  const cancelledCount = sortedBookings.filter((b) => b.status === 'cancelled').length
  const bookingsLast90Days = sortedBookings.filter(
    (b) => b.status !== 'cancelled' && new Date(b.start_time).getTime() >= ninetyDaysAgoMs
  ).length

  const nonCancelledBookings = sortedBookings.filter((b) => b.status !== 'cancelled')
  const lastPastBooking = nonCancelledBookings.find(
    (b) => new Date(b.start_time).getTime() <= now.getTime()
  )
  const latestBooking = lastPastBooking || nonCancelledBookings[0] || null
  const lastBookingDate = latestBooking ? latestBooking.start_time : null
  const daysSinceLastBooking = lastPastBooking ? diffDays(lastPastBooking.start_time, now) : null

  const activeProjectsCount = params.projects.filter((p) => p.status !== 'delivered').length
  const deliveredCount = params.projects.filter((p) => p.status === 'delivered').length

  const unpaidInvoices = params.invoices.filter((inv) => inv.status === 'unpaid')
  const paidInvoices = params.invoices.filter((inv) => inv.status === 'paid')
  const overdueUnpaidCount = unpaidInvoices.filter(
    (inv) => inv.due_date && new Date(inv.due_date).getTime() < now.getTime()
  ).length

  const interactionsAvailable = params.interactionsAvailable !== false
  const sortedInteractions = [...params.interactions].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  )
  const upcomingFollowUps = sortedInteractions
    .map((i) => i.follow_up_date)
    .filter((d): d is string => Boolean(d && d >= nowIso.slice(0, 10)))
    .sort()

  let relationshipStage: ArtistRelationshipStage = 'New Inquiry'
  if (upcomingConfirmedCount > 0) {
    relationshipStage = 'Upcoming Booking'
  } else if (activeProjectsCount > 0) {
    relationshipStage = 'Active Project'
  } else if (
    params.artist.status === 'inactive' ||
    (sortedBookings.length > 0 &&
      upcomingCount === 0 &&
      daysSinceLastBooking !== null &&
      daysSinceLastBooking >= 60)
  ) {
    relationshipStage = 'Inactive Artist'
  } else if (
    sortedBookings.length > 0 ||
    params.projects.length > 0 ||
    sortedInteractions.length > 0
  ) {
    relationshipStage = 'Existing Artist'
  }

  const missingAreas: string[] = []
  if (sortedBookings.length === 0) missingAreas.push('No booking history recorded')
  if (params.projects.length === 0) missingAreas.push('No project history recorded')
  if (!params.canViewInvoices) {
    missingAreas.push('Invoice history restricted to Owner/Admin roles')
  } else if (params.invoices.length === 0) {
    missingAreas.push('No invoice records found')
  }
  if (!interactionsAvailable) {
    missingAreas.push('Interaction timeline table not yet migrated')
  } else if (sortedInteractions.length === 0) {
    missingAreas.push('No CRM interaction notes recorded')
  }

  return {
    referenceDateIso: nowIso,
    studioName: params.studioName,
    artist: {
      id: params.artist.id,
      name: params.artist.name,
      genre: params.artist.genre,
      status: params.artist.status,
      hasEmail: Boolean(params.artist.email?.trim()),
      hasPhone: Boolean(params.artist.phone?.trim()),
      hasPortalAccount: Boolean(params.artist.profile_id),
      createdAt: params.artist.created_at,
    },
    relationshipStage,
    bookingSummary: {
      totalBookings: sortedBookings.length,
      upcomingCount,
      upcomingConfirmedCount,
      upcomingPendingCount,
      completedCount,
      cancelledCount,
      bookingsLast90Days,
      lastBookingDate,
      daysSinceLastBooking,
      upcomingConfirmedBookings: upcomingConfirmedBookings.slice(0, 5).map((b) => ({
        date: b.start_time,
        roomName: b.room_name ?? null,
        notes: cleanSnippet(b.notes, 160),
      })),
      recentBookings: sortedBookings.slice(0, 8).map((b) => ({
        date: b.start_time,
        status: b.status,
        roomName: b.room_name ?? null,
        notes: cleanSnippet(b.notes, 160),
      })),
    },
    projectSummary: {
      totalProjects: params.projects.length,
      activeProjectsCount,
      deliveredCount,
      projects: params.projects.slice(0, 8).map((p) => ({
        title: p.title,
        type: p.type,
        status: p.status,
        progress: p.progress,
        tracks: p.tracks,
        deadline: p.deadline,
      })),
    },
    invoiceSummary: params.canViewInvoices
      ? {
          access: 'available',
          totalInvoices: params.invoices.length,
          unpaidCount: unpaidInvoices.length,
          unpaidAmountInr: unpaidInvoices.reduce((sum, inv) => sum + Number(inv.amount || 0), 0),
          paidCount: paidInvoices.length,
          paidAmountInr: paidInvoices.reduce((sum, inv) => sum + Number(inv.amount || 0), 0),
          overdueUnpaidCount,
        }
      : {
          access: 'restricted_by_role',
        },
    interactionSummary: {
      available: interactionsAvailable,
      totalInteractions: sortedInteractions.length,
      nextScheduledFollowUp: upcomingFollowUps[0] ?? null,
      recentInteractions: sortedInteractions.slice(0, 8).map((i) => ({
        type: i.interaction_type,
        date: i.created_at,
        notes: cleanSnippet(i.notes, 200) || '',
        followUpDate: i.follow_up_date,
      })),
    },
    dataCompleteness: {
      hasBookings: sortedBookings.length > 0,
      hasProjects: params.projects.length > 0,
      hasInvoicesData: params.canViewInvoices && params.invoices.length > 0,
      hasInteractions: interactionsAvailable && sortedInteractions.length > 0,
      missingAreas,
    },
  }
}

/**
 * Builds a studio-wide CRM context snapshot for AI Recommendations.
 * Capped to keep prompts responsive and focused on the most relevant artists.
 */
export function buildStudioRecommendationsContext(params: {
  studioName: string
  canViewInvoices: boolean
  interactionsAvailable: boolean
  artists: Array<{
    id: string
    name: string
    genre: string | null
    email: string | null
    phone: string | null
    status: string | null
    profile_id: string | null
  }>
  bookings: Array<{
    artist_id: string
    start_time: string
    status: BookingStatus
  }>
  projects: Array<{
    artist_id: string
    title: string
    type: string | null
    status: ProjectStatus | null
    progress: number | null
    deadline: string | null
  }>
  invoices: Array<{
    artist_id: string
    amount: number
    status: InvoiceStatus
    due_date: string | null
  }>
  interactions: Array<{
    artist_id: string
    follow_up_date: string | null
    created_at: string
  }>
  accessRequests: Array<{
    artist_id: string | null
    requested_artist_name: string
    status: string
  }>
  now?: Date
}): StudioCrmRecommendationsContext {
  const now = params.now ?? new Date()
  const nowMs = now.getTime()
  const todayIso = now.toISOString().slice(0, 10)

  const snapshots: StudioRecommendationArtistSnapshot[] = params.artists.slice(0, 35).map((artist) => {
    const artistBookings = params.bookings
      .filter((b) => b.artist_id === artist.id)
      .sort((a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime())

    const nonCancelled = artistBookings.filter((b) => b.status !== 'cancelled')
    const upcoming = nonCancelled
      .filter((b) => new Date(b.start_time).getTime() >= nowMs)
      .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
    const past = nonCancelled.filter((b) => new Date(b.start_time).getTime() < nowMs)
    const lastPast = past[0] || null

    const artistProjects = params.projects.filter((p) => p.artist_id === artist.id)
    const activeProjects = artistProjects
      .filter((p) => p.status !== 'delivered')
      .slice(0, 5)
      .map((p) => ({
        title: p.title,
        type: p.type,
        status: p.status,
        progress: p.progress,
        deadline: p.deadline,
      }))
    const deliveredProjectsCount = artistProjects.filter((p) => p.status === 'delivered').length

    const artistInvoices = params.canViewInvoices
      ? params.invoices.filter((i) => i.artist_id === artist.id)
      : []
    const unpaid = artistInvoices.filter((i) => i.status === 'unpaid')
    const overdueUnpaidCount = unpaid.filter(
      (i) => i.due_date && new Date(i.due_date).getTime() < nowMs
    ).length

    const artistInteractions = params.interactions
      .filter((i) => i.artist_id === artist.id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    const nextFollowUpDate =
      artistInteractions
        .map((i) => i.follow_up_date)
        .filter((d): d is string => Boolean(d && d >= todayIso))
        .sort()[0] ?? null

    const hasPendingAccessRequest = params.accessRequests.some(
      (r) =>
        r.status === 'pending' &&
        (r.artist_id === artist.id ||
          r.requested_artist_name.trim().toLowerCase() === artist.name.trim().toLowerCase())
    )

    return {
      artistId: artist.id,
      artistName: artist.name,
      genre: artist.genre,
      status: artist.status,
      hasPortalAccount: Boolean(artist.profile_id),
      hasContactInfo: Boolean(artist.email?.trim() || artist.phone?.trim()),
      totalBookings: artistBookings.length,
      upcomingBookingsCount: upcoming.length,
      nextUpcomingBookingDate: upcoming[0]?.start_time ?? null,
      lastBookingDate: lastPast?.start_time ?? null,
      daysSinceLastBooking: lastPast ? diffDays(lastPast.start_time, now) : null,
      activeProjects,
      deliveredProjectsCount,
      invoiceAccess: params.canViewInvoices ? 'available' : 'restricted_by_role',
      unpaidInvoicesCount: unpaid.length,
      unpaidInvoicesAmountInr: unpaid.reduce((s, inv) => s + Number(inv.amount || 0), 0),
      overdueUnpaidCount,
      totalInteractions: artistInteractions.length,
      lastInteractionDate: artistInteractions[0]?.created_at ?? null,
      nextFollowUpDate,
      hasPendingAccessRequest,
    }
  })

  return {
    referenceDateIso: now.toISOString(),
    studioName: params.studioName,
    invoiceAccess: params.canViewInvoices ? 'available' : 'restricted_by_role',
    interactionsAvailable: params.interactionsAvailable,
    totalArtists: params.artists.length,
    artists: snapshots,
  }
}

export function buildArtistInsightsPrompt(context: ArtistCrmContext): string {
  return [
    'You are an intelligent CRM analyst for a professional recording and music production studio.',
    'Analyze the following verified database snapshot for ONE artist and return strictly valid JSON matching the required schema.',
    '',
    'CRITICAL GROUNDING RULES:',
    '1. ONLY cite facts explicitly present in the JSON context below.',
    '2. NEVER imply an existing or upcoming booking unless bookingSummary.upcomingConfirmedCount > 0 or totalBookings > 0.',
    '3. NEVER imply prior calls, meetings, or conversations when interactionSummary.totalInteractions === 0.',
    '4. NEVER invent studio prices, discounts, promises, songs, or unsupported numerical lead scores.',
    '5. If a category (bookings, projects, invoices, or interaction history) has zero records or is restricted by role, state that clearly in insufficientDataNotes and reflect it honestly.',
    '6. Distinguish clearly between New Inquiries (zero bookings/projects/interactions) and Existing Artists.',
    '',
    'REQUIRED JSON SHAPE:',
    '{',
    '  "relationshipSummary": "2-3 sentence factual overview of the studio relationship with this artist",',
    '  "engagementStatus": "Active" | "Warm" | "At Risk" | "New Inquiry" | "Inactive" | "Insufficient Data",',
    '  "engagementSummary": "1-2 sentence explanation grounded in booking frequency, active projects, and recent interactions",',
    '  "importantObservations": ["1-4 factual observations directly backed by CRM records"],',
    '  "businessOpportunities": ["1-3 realistic studio opportunities grounded in genre, projects, or booking cadence"],',
    '  "recommendedNextActions": ["1-4 concrete next actions for studio staff"],',
    '  "retentionConcerns": ["0-3 factual concerns, or empty array if none observed"],',
    '  "insufficientDataNotes": ["explicit list of missing/restricted CRM data areas"]',
    '}',
    '',
    'VERIFIED ARTIST CRM CONTEXT:',
    JSON.stringify(context, null, 2),
  ].join('\n')
}

export function buildFollowUpContextualGuidance(context: ArtistCrmContext): {
  stage: ArtistRelationshipStage
  contextualInstructions: string[]
  strictProhibitions: string[]
} {
  const contextualInstructions: string[] = []
  const strictProhibitions: string[] = [
    'NEVER invent studio rates, prices, percentage discounts, package deals, turnaround guarantees, or unrecorded commitments.',
    'NEVER imply this message has already been sent.',
  ]

  const { bookingSummary, projectSummary, invoiceSummary, interactionSummary, relationshipStage } =
    context

  if (
    bookingSummary.totalBookings === 0 &&
    projectSummary.totalProjects === 0 &&
    interactionSummary.totalInteractions === 0
  ) {
    contextualInstructions.push(
      `NEW INQUIRY STRATEGY: ${context.artist.name} has ZERO bookings, ZERO projects, and ZERO prior recorded interactions. Use warm introductory language introducing ${context.studioName}, acknowledge only their artist/band name and genre (if recorded), and invite them to share their recording or production requirements and preferred dates.`
    )
  }

  if (bookingSummary.upcomingConfirmedCount > 0) {
    contextualInstructions.push(
      `UPCOMING CONFIRMED BOOKING STRATEGY: Reference ONLY the verified confirmed booking details (exact date/time and roomName) listed in bookingSummary.upcomingConfirmedBookings.`
    )
  } else if (bookingSummary.upcomingPendingCount > 0) {
    contextualInstructions.push(
      `PENDING BOOKING REQUEST STRATEGY: This artist has an unconfirmed pending booking request. Refer to it strictly as a pending request awaiting confirmation—do NOT state that the session is confirmed.`
    )
  } else {
    strictProhibitions.push(
      'NEVER imply or mention an existing confirmed booking, upcoming studio session, or preparing for upcoming sessions with us.'
    )
  }

  if (bookingSummary.totalBookings === 0) {
    strictProhibitions.push(
      'NEVER imply or mention previous studio sessions, past bookings, or earlier visits with the studio.'
    )
  } else if (bookingSummary.completedCount > 0 && relationshipStage !== 'Inactive Artist') {
    contextualInstructions.push(
      `EXISTING ARTIST STRATEGY: This artist has ${bookingSummary.completedCount} completed booking(s). Reference verified past activity accurately without fabricating unrecorded session outcomes.`
    )
  }

  if (relationshipStage === 'Inactive Artist') {
    contextualInstructions.push(
      `INACTIVE ARTIST STRATEGY: Reconnect warmly and invite ${context.artist.name} back to ${context.studioName} without inventing or speculating any reason for why they have not booked recently.`
    )
  }

  if (projectSummary.activeProjectsCount > 0) {
    contextualInstructions.push(
      `ACTIVE PROJECT STRATEGY: Reference ONLY the actual active project title(s), type, status, progress, or deadline listed in projectSummary.projects.`
    )
  }
  if (projectSummary.totalProjects === 0) {
    strictProhibitions.push(
      'NEVER claim or imply the artist has an active, ongoing, or past project/album/EP/mix with the studio.'
    )
  }

  if (interactionSummary.totalInteractions === 0) {
    strictProhibitions.push(
      'NEVER reference previous calls, conversations, chats, meetings, or emails (no interaction history exists).'
    )
  } else {
    contextualInstructions.push(
      `INTERACTION HISTORY AVAILABLE: You may reference verified recent notes from interactionSummary.recentInteractions if relevant.`
    )
  }

  if (invoiceSummary.access === 'available' && invoiceSummary.unpaidCount > 0) {
    contextualInstructions.push(
      `UNPAID INVOICE CONTEXT: Verified unpaid billing exists (${invoiceSummary.unpaidCount} unpaid invoice(s) totaling INR ${invoiceSummary.unpaidAmountInr}). Reference exact figures only when relevant to the staff purpose.`
    )
  } else {
    strictProhibitions.push(
      'NEVER mention unpaid, overdue, or outstanding invoices, payment due amounts, or currency figures.'
    )
  }

  return {
    stage: relationshipStage,
    contextualInstructions,
    strictProhibitions,
  }
}

export function buildFollowUpPrompt(
  context: ArtistCrmContext,
  input: FollowUpRequestInput,
  correctiveViolations: string[] = []
): string {
  const guidance = buildFollowUpContextualGuidance(context)

  const lines = [
    'You are drafting a client communication on behalf of a music recording studio.',
    'Generate a personalized, ready-to-edit message strictly grounded ONLY in the verified CRM data below.',
    '',
    `DETECTED ARTIST STAGE: ${guidance.stage}`,
    '',
    'CONTEXTUAL MESSAGING STRATEGY:',
    ...guidance.contextualInstructions.map((item, idx) => `${idx + 1}. ${item}`),
    '',
    'STRICT PROHIBITIONS (DO NOT VIOLATE):',
    ...guidance.strictProhibitions.map((item, idx) => `${idx + 1}. ${item}`),
    '',
    'CHANNEL & TONE FORMAT:',
    '- WhatsApp: concise, natural, conversational formatting (MUST set "subject": null).',
    '- Email: polished email structure with a clear subject line and sign-off from the studio team.',
    '- Tone must strictly match: Professional, Friendly, or Persuasive.',
    '- Notice: Even if the staff purpose label says "Booking Check-in" or similar, adapt your wording strictly to the artist\'s verified CRM stage (e.g., for a New Inquiry with 0 bookings, invite them to book rather than assuming a booking already exists).',
  ]

  if (correctiveViolations.length > 0) {
    lines.push(
      '',
      'CORRECTION REQUIRED (YOUR PREVIOUS DRAFT VIOLATED GROUNDING RULES):',
      ...correctiveViolations.map((v) => `- ${v}`),
      'Rewrite the message strictly removing every unsupported claim above.'
    )
  }

  lines.push(
    '',
    'STAFF REQUEST:',
    JSON.stringify(
      {
        purpose: input.purpose.trim(),
        additionalContext: input.context?.trim() || 'None provided',
        tone: input.tone,
        channel: input.channel,
      },
      null,
      2
    ),
    '',
    'REQUIRED JSON SHAPE:',
    '{',
    '  "subject": "Email subject line (MUST be null when channel is WhatsApp)",',
    '  "message": "The complete message draft ready for staff review and editing",',
    '  "groundedNotes": ["1-3 short bullets noting which verified CRM facts were used"]',
    '}',
    '',
    'VERIFIED ARTIST CRM CONTEXT:',
    JSON.stringify(context, null, 2)
  )

  return lines.join('\n')
}

export function buildCrmRecommendationsPrompt(context: StudioCrmRecommendationsContext): string {
  return [
    'You are an intelligent CRM strategist for a music recording studio.',
    'Review the verified studio artist snapshots below and return actionable CRM recommendations as strictly valid JSON.',
    '',
    'OPPORTUNITY TYPES TO LOOK FOR (ONLY WHEN ACTUALLY SUPPORTED BY THE DATA):',
    '- Artists who have not booked recently (stale cadence)',
    '- Artists with upcoming bookings (session prep / check-in)',
    '- New inquiries or pending portal access requests',
    '- Active projects in progress, mixing, or mastering needing follow-up or near deadline',
    '- Unpaid or overdue invoices (ONLY when invoiceAccess === "available" and unpaidInvoicesCount > 0)',
    '- Artists with repeat-booking potential based on completed bookings/delivered projects',
    '- Potential additional studio services (e.g., mixing, mastering) grounded in project history',
    '',
    'CRITICAL GROUNDING RULES:',
    '1. ONLY recommend artists listed in the JSON snapshot using their exact "artistId" and "artistName".',
    '2. NEVER imply confirmed bookings unless upcomingBookingsCount > 0, and never imply prior conversations when totalInteractions === 0.',
    '3. NEVER invent numerical lead scores, conversion percentages, revenue predictions, prices, or unrecorded facts.',
    '4. Cite concrete supporting figures from the snapshot in "supportingData" (e.g., "0 bookings, status: new" or "1 unpaid invoice totaling INR 8,000").',
    '5. Priority must be strictly one of: "Low", "Medium", "High".',
    '6. If there are fewer artists or sparse data, return only genuinely supported recommendations (at most 8) and note data gaps in "insufficientDataNotes".',
    '',
    'REQUIRED JSON SHAPE:',
    '{',
    '  "studioSummary": "1-2 sentence overview of current studio CRM pipeline health",',
    '  "recommendations": [',
    '    {',
    '      "artistId": "exact UUID from input",',
    '      "artistName": "exact artistName from input",',
    '      "category": "e.g. Retention | Upcoming Session | Project Follow-Up | Billing | Repeat Booking | New Inquiry",',
    '      "reason": "Why this artist needs attention now",',
    '      "supportingData": "Specific factual data points from the database",',
    '      "suggestedAction": "Practical next step for studio staff",',
    '      "priority": "High" | "Medium" | "Low"',
    '    }',
    '  ],',
    '  "insufficientDataNotes": ["Any missing/restricted studio data areas"]',
    '}',
    '',
    'VERIFIED STUDIO CRM SNAPSHOT:',
    JSON.stringify(context, null, 2),
  ].join('\n')
}

function parseJsonPayload(raw: string): unknown {
  const trimmed = raw.trim()
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  const jsonText = fenceMatch ? fenceMatch[1].trim() : trimmed
  try {
    return JSON.parse(jsonText)
  } catch {
    throw new Error('Invalid AI response: malformed JSON returned by AI provider.')
  }
}

function asNonEmptyString(val: unknown, fieldName: string, maxLength = 2500): string {
  if (typeof val !== 'string' || val.trim().length === 0) {
    throw new Error(`Invalid AI response: "${fieldName}" must be a non-empty string.`)
  }
  return val.trim().slice(0, maxLength)
}

function asStringArray(val: unknown, fieldName: string, maxItems = 8): string[] {
  if (!Array.isArray(val)) {
    throw new Error(`Invalid AI response: "${fieldName}" must be an array of strings.`)
  }
  return val
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .slice(0, maxItems)
    .map((item) => item.trim().slice(0, 500))
}

export function validateArtistInsightsResponse(
  rawText: string,
  generatedAt = new Date().toISOString()
): ArtistInsightsResult {
  const parsed = parseJsonPayload(rawText)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid AI response: expected a JSON object for artist insights.')
  }
  const obj = parsed as Record<string, unknown>

  const engagementStatus = obj.engagementStatus
  if (
    typeof engagementStatus !== 'string' ||
    !VALID_ENGAGEMENT_STATUSES.includes(engagementStatus as EngagementStatus)
  ) {
    throw new Error('Invalid AI response: unsupported engagementStatus value.')
  }

  return {
    relationshipSummary: asNonEmptyString(obj.relationshipSummary, 'relationshipSummary'),
    engagementStatus: engagementStatus as EngagementStatus,
    engagementSummary: asNonEmptyString(obj.engagementSummary, 'engagementSummary'),
    importantObservations: asStringArray(obj.importantObservations, 'importantObservations'),
    businessOpportunities: asStringArray(obj.businessOpportunities, 'businessOpportunities'),
    recommendedNextActions: asStringArray(obj.recommendedNextActions, 'recommendedNextActions'),
    retentionConcerns: asStringArray(obj.retentionConcerns, 'retentionConcerns'),
    insufficientDataNotes: asStringArray(obj.insufficientDataNotes, 'insufficientDataNotes'),
    generatedAt,
  }
}

export function validateFollowUpResponse(
  rawText: string,
  channel: FollowUpChannel,
  tone: FollowUpTone,
  generatedAt = new Date().toISOString()
): FollowUpMessageResult {
  const parsed = parseJsonPayload(rawText)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid AI response: expected a JSON object for follow-up draft.')
  }
  const obj = parsed as Record<string, unknown>

  const message = asNonEmptyString(obj.message, 'message', 4000)
  const subject =
    channel === 'Email'
      ? asNonEmptyString(obj.subject ?? 'Following up from the studio', 'subject', 200)
      : null

  const groundedNotes = Array.isArray(obj.groundedNotes)
    ? asStringArray(obj.groundedNotes, 'groundedNotes', 5)
    : []

  return {
    subject,
    message,
    channel,
    tone,
    groundedNotes,
    generatedAt,
  }
}

export interface FollowUpGroundingValidation {
  valid: boolean
  violations: string[]
}

/**
 * Deterministically checks a generated follow-up draft against the artist's verified
 * CRM context to block unsupported claims (e.g., mentioning upcoming sessions when
 * totalBookings === 0, prior calls when totalInteractions === 0, or invented prices).
 */
export function validateFollowUpGrounding(
  draft: Pick<FollowUpMessageResult, 'subject' | 'message'>,
  context: ArtistCrmContext
): FollowUpGroundingValidation {
  const fullText = [draft.subject || '', draft.message].join('\n')
  const violations: string[] = []

  if (context.bookingSummary.upcomingConfirmedCount === 0) {
    if (context.bookingSummary.upcomingCount === 0) {
      if (
        /\b(?:prepare|preparing|ready|ahead of|looking forward to)\s+(?:for\s+|to\s+)?your\s+(?:upcoming|scheduled|confirmed|booked)\s+(?:[a-z]+\s+){0,4}(?:session|sessions|booking|bookings)\b/i.test(
          fullText
        ) ||
        /\byour\s+(?:upcoming|scheduled|confirmed|booked)\s+(?:[a-z]+\s+){0,4}(?:session|sessions|booking|bookings)\b/i.test(
          fullText
        ) ||
        /\bwe\s+(?:have|'ve)\s+(?:confirmed|booked|scheduled)\s+your\s+(?:[a-z]+\s+){0,3}(?:session|sessions|booking|bookings)\b/i.test(
          fullText
        )
      ) {
        violations.push(
          'Message implies an upcoming or confirmed booking, but this artist has 0 upcoming bookings.'
        )
      }
    } else if (
      /\byour\s+confirmed\s+(?:[a-z]+\s+){0,3}(?:session|sessions|booking|bookings)\b/i.test(
        fullText
      ) ||
      /\byour\s+(?:session|booking)\s+is\s+confirmed\b/i.test(fullText)
    ) {
      violations.push(
        'Message claims a confirmed booking, but only unconfirmed pending booking requests exist.'
      )
    }
  }

  if (context.bookingSummary.totalBookings === 0) {
    if (
      /\byour\s+(?:last|previous|past|earlier)\s+(?:[a-z]+\s+){0,3}(?:session|sessions|booking|bookings|visit)\b/i.test(
        fullText
      ) ||
      /\b(?:great|loved|enjoyed)\s+(?:working|recording|having\s+you)\s+(?:with\s+you\s+)?(?:again|last\s+time|previously)\b/i.test(
        fullText
      ) ||
      /\bsince\s+your\s+last\s+(?:session|booking|visit)\b/i.test(fullText)
    ) {
      violations.push(
        'Message implies previous studio sessions, but this artist has 0 recorded bookings.'
      )
    }
  }

  if (context.interactionSummary.totalInteractions === 0) {
    if (
      /\b(?:following\s+up\s+on|per|as\s+per|from)\s+our\s+(?:last|previous|recent|earlier)\s+(?:call|conversation|chat|meeting|email|message|discussion)\b/i.test(
        fullText
      ) ||
      /\bas\s+we\s+(?:previously\s+)?discussed\b/i.test(fullText) ||
      /\bsince\s+we\s+last\s+(?:spoke|talked|chatted|met)\b/i.test(fullText)
    ) {
      violations.push(
        'Message implies prior calls or conversations, but this artist has 0 interaction history records.'
      )
    }
  }

  if (context.projectSummary.totalProjects === 0) {
    if (
      /\byour\s+(?:current|ongoing|active)\s+(?:[a-z]+\s+){0,3}(?:project|projects|ep|album|single|mix|master)\b/i.test(
        fullText
      ) ||
      /\bupdate\s+on\s+your\s+(?:[a-z]+\s+){0,2}(?:project|ep|album|mix|master)\b/i.test(fullText)
    ) {
      violations.push(
        'Message references an ongoing project, but this artist has 0 recorded projects.'
      )
    }
  }

  if (
    /\b\d+\s*%\s*(?:off|discount)\b/i.test(fullText) ||
    /\b(?:special|exclusive)\s+(?:discount|offer|rate)\s+(?:of|for)\b/i.test(fullText) ||
    /\bwe\s+guarantee\b/i.test(fullText)
  ) {
    violations.push('Message contains unverified pricing, discount, or delivery commitment.')
  }

  const hasGroundedUnpaidInvoices =
    context.invoiceSummary.access === 'available' && context.invoiceSummary.unpaidCount > 0
  if (!hasGroundedUnpaidInvoices) {
    if (
      /\b(?:unpaid|overdue|outstanding|pending)\s+(?:invoice|invoices|balance|payment|dues)\b/i.test(
        fullText
      ) ||
      /(?:₹|INR|Rs\.?|\$)\s*\d[\d,]*(?:\.\d+)?/i.test(fullText)
    ) {
      violations.push(
        'Message references unpaid balances or monetary figures without accessible unpaid invoice records.'
      )
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  }
}

export function validateCrmRecommendationsResponse(
  rawText: string,
  validArtists: Array<{ id: string; name: string }>,
  generatedAt = new Date().toISOString()
): CrmRecommendationsResult {
  const parsed = parseJsonPayload(rawText)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid AI response: expected a JSON object for CRM recommendations.')
  }
  const obj = parsed as Record<string, unknown>

  const studioSummary = asNonEmptyString(obj.studioSummary, 'studioSummary')
  if (!Array.isArray(obj.recommendations)) {
    throw new Error('Invalid AI response: "recommendations" must be an array.')
  }

  const artistById = new Map(validArtists.map((a) => [a.id, a]))
  const artistByLowerName = new Map(validArtists.map((a) => [a.name.trim().toLowerCase(), a]))

  const verifiedItems: CrmRecommendationItem[] = []
  for (const rawItem of obj.recommendations.slice(0, 10)) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      throw new Error('Invalid AI response: recommendation item must be an object.')
    }
    const item = rawItem as Record<string, unknown>
    const rawId = typeof item.artistId === 'string' ? item.artistId.trim() : ''
    const rawName = typeof item.artistName === 'string' ? item.artistName.trim() : ''

    const matchedArtist =
      artistById.get(rawId) || artistByLowerName.get(rawName.toLowerCase()) || null
    if (!matchedArtist) {
      throw new Error(
        `Invalid AI response: recommendation references unknown artist "${rawName || rawId}".`
      )
    }

    const priority = item.priority
    if (
      typeof priority !== 'string' ||
      !VALID_RECOMMENDATION_PRIORITIES.includes(priority as RecommendationPriority)
    ) {
      throw new Error('Invalid AI response: recommendation priority must be Low, Medium, or High.')
    }

    verifiedItems.push({
      artistId: matchedArtist.id,
      artistName: matchedArtist.name,
      category: asNonEmptyString(item.category, 'category', 80),
      reason: asNonEmptyString(item.reason, 'reason', 600),
      supportingData: asNonEmptyString(item.supportingData, 'supportingData', 600),
      suggestedAction: asNonEmptyString(item.suggestedAction, 'suggestedAction', 600),
      priority: priority as RecommendationPriority,
    })
  }

  const insufficientDataNotes = Array.isArray(obj.insufficientDataNotes)
    ? asStringArray(obj.insufficientDataNotes, 'insufficientDataNotes', 8)
    : []

  return {
    studioSummary,
    recommendations: verifiedItems,
    insufficientDataNotes,
    generatedAt,
  }
}
