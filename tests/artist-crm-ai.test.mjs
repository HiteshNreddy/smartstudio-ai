import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  buildArtistCrmContext,
  buildFollowUpContextualGuidance,
  buildFollowUpPrompt,
  validateArtistInsightsResponse,
  validateCrmRecommendationsResponse,
  validateFollowUpGrounding,
  validateFollowUpResponse,
} from '../src/lib/ai/crm-schemas.ts'
import {
  generateGeminiJsonText,
  parseRetryAfterHeaderMs,
  computeRetryDelayMs,
  AiProviderConfigError,
  AiProviderUpstreamError,
} from '../src/lib/ai/gemini-client.ts'
import {
  CrmHttpError,
  generateArtistFollowUpForStudio,
  generateArtistInsightsForStudio,
  generateStudioRecommendationsForStudio,
} from '../src/lib/ai/crm-service.ts'

const STUDIO_1_ID = '11111111-1111-4111-8111-111111111111'
const STUDIO_2_ID = '22222222-2222-4222-8222-222222222222'
const ARTIST_1_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ARTIST_2_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const ARTIST_EMPTY_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

/**
 * Lightweight Supabase query mock supporting eq/order/limit/single chaining
 * while recording every filter applied to assert strict artist & studio isolation.
 */
function createMockSupabase(tables, options = {}) {
  const queryLog = []

  function makeChain(tableName) {
    const state = {
      table: tableName,
      filters: [],
    }

    const execute = () => {
      queryLog.push({ table: state.table, filters: [...state.filters] })

      if (options.missingTables?.includes(state.table)) {
        return {
          data: null,
          error: {
            code: '42P01',
            message: `relation "public.${state.table}" does not exist`,
          },
        }
      }

      const rows = (tables[state.table] || []).filter((row) =>
        state.filters.every(([col, val]) => row[col] === val)
      )
      return { data: rows, error: null }
    }

    const chain = {
      select() {
        return chain
      },
      eq(col, val) {
        state.filters.push([col, val])
        return chain
      },
      order() {
        return chain
      },
      limit() {
        return chain
      },
      single() {
        const res = execute()
        if (res.error) return Promise.resolve({ data: null, error: res.error })
        if (!res.data || res.data.length === 0) {
          return Promise.resolve({ data: null, error: { code: 'PGRST116', message: 'Not found' } })
        }
        return Promise.resolve({ data: res.data[0], error: null })
      },
      then(resolve, reject) {
        return Promise.resolve(execute()).then(resolve, reject)
      },
    }

    return chain
  }

  return {
    queryLog,
    from(tableName) {
      return makeChain(tableName)
    },
  }
}

const SAMPLE_TABLES = {
  artists: [
    {
      id: ARTIST_1_ID,
      studio_id: STUDIO_1_ID,
      profile_id: '99999999-9999-4999-8999-999999999999',
      name: 'Rohan & The Beats',
      genre: 'Indie Pop',
      email: 'rohan@example.com',
      phone: '+91 98765 43210',
      status: 'active',
      created_at: '2026-09-01T10:00:00.000Z',
      updated_at: '2026-12-01T10:00:00.000Z',
    },
    {
      id: ARTIST_EMPTY_ID,
      studio_id: STUDIO_1_ID,
      profile_id: null,
      name: 'New Acoustic Inquiry',
      genre: null,
      email: null,
      phone: null,
      status: 'new',
      created_at: '2026-12-07T10:00:00.000Z',
      updated_at: '2026-12-07T10:00:00.000Z',
    },
    {
      id: ARTIST_2_ID,
      studio_id: STUDIO_2_ID,
      profile_id: null,
      name: 'SoundWave Secret Band',
      genre: 'Metal',
      email: 'secret@soundwave.test',
      phone: null,
      status: 'active',
      created_at: '2026-10-01T10:00:00.000Z',
      updated_at: '2026-12-02T10:00:00.000Z',
    },
  ],
  bookings: [
    {
      id: 'bk-1',
      studio_id: STUDIO_1_ID,
      artist_id: ARTIST_1_ID,
      start_time: '2026-12-12T10:00:00.000Z',
      end_time: '2026-12-12T14:00:00.000Z',
      status: 'confirmed',
      notes: 'Vocal tracking',
      rooms: { name: 'Studio A' },
    },
    {
      id: 'bk-2',
      studio_id: STUDIO_2_ID,
      artist_id: ARTIST_2_ID,
      start_time: '2026-12-14T10:00:00.000Z',
      end_time: '2026-12-14T12:00:00.000Z',
      status: 'confirmed',
      notes: 'Confidential Studio 2 session',
      rooms: { name: 'Room X' },
    },
  ],
  projects: [
    {
      id: 'prj-1',
      studio_id: STUDIO_1_ID,
      artist_id: ARTIST_1_ID,
      title: 'Monsoon Echoes EP',
      type: 'EP Mixing',
      progress: 65,
      tracks: 4,
      deadline: '2026-12-20T00:00:00.000Z',
      status: 'mixing',
    },
  ],
  invoices: [
    {
      id: 'inv-1',
      studio_id: STUDIO_1_ID,
      artist_id: ARTIST_1_ID,
      amount: 12000,
      status: 'unpaid',
      due_date: '2026-12-01T00:00:00.000Z',
      created_at: '2026-11-20T00:00:00.000Z',
    },
  ],
  artist_interactions: [
    {
      id: 'int-1',
      studio_id: STUDIO_1_ID,
      artist_id: ARTIST_1_ID,
      interaction_type: 'whatsapp',
      notes: 'Confirmed vocal mic preference for Dec 12 session.',
      follow_up_date: '2026-12-10',
      created_by: 'usr-owner-1',
      created_at: '2026-12-05T11:30:00.000Z',
    },
  ],
  studio_access_requests: [],
}

describe('Artist CRM AI — Grounding Context & Schema Validation', () => {
  test('buildArtistCrmContext computes metrics accurately and strips sensitive identifiers', () => {
    const ctx = buildArtistCrmContext({
      studioName: 'Muzico Studios',
      artist: SAMPLE_TABLES.artists[0],
      bookings: SAMPLE_TABLES.bookings.filter((b) => b.artist_id === ARTIST_1_ID),
      projects: SAMPLE_TABLES.projects,
      invoices: SAMPLE_TABLES.invoices,
      canViewInvoices: true,
      interactions: SAMPLE_TABLES.artist_interactions,
      now: new Date('2026-12-08T12:00:00.000Z'),
    })

    assert.equal(ctx.artist.name, 'Rohan & The Beats')
    assert.equal(ctx.artist.hasPortalAccount, true)
    assert.equal('profile_id' in ctx.artist, false, 'Must not expose raw profile_id to AI')
    assert.equal(ctx.bookingSummary.upcomingCount, 1)
    assert.equal(ctx.projectSummary.activeProjectsCount, 1)
    assert.equal(ctx.invoiceSummary.access, 'available')
    if (ctx.invoiceSummary.access === 'available') {
      assert.equal(ctx.invoiceSummary.unpaidCount, 1)
      assert.equal(ctx.invoiceSummary.overdueUnpaidCount, 1)
      assert.equal(ctx.invoiceSummary.unpaidAmountInr, 12000)
    }
    assert.equal(ctx.interactionSummary.totalInteractions, 1)
    assert.equal(ctx.interactionSummary.nextScheduledFollowUp, '2026-12-10')
    assert.deepEqual(ctx.dataCompleteness.missingAreas, [])
  })

  test('buildArtistCrmContext handles empty/incomplete artist profiles explicitly', () => {
    const ctx = buildArtistCrmContext({
      studioName: 'Muzico Studios',
      artist: SAMPLE_TABLES.artists[1],
      bookings: [],
      projects: [],
      invoices: [],
      canViewInvoices: false,
      interactions: [],
      now: new Date('2026-12-08T12:00:00.000Z'),
    })

    assert.equal(ctx.bookingSummary.totalBookings, 0)
    assert.equal(ctx.projectSummary.totalProjects, 0)
    assert.equal(ctx.invoiceSummary.access, 'restricted_by_role')
    assert.equal(ctx.dataCompleteness.hasBookings, false)
    assert.equal(ctx.dataCompleteness.hasProjects, false)
    assert.ok(ctx.dataCompleteness.missingAreas.includes('No booking history recorded'))
    assert.ok(ctx.dataCompleteness.missingAreas.includes('No project history recorded'))
    assert.ok(ctx.dataCompleteness.missingAreas.includes('Invoice history restricted to Owner/Admin roles'))
    assert.ok(ctx.dataCompleteness.missingAreas.includes('No CRM interaction notes recorded'))
  })

  test('validateArtistInsightsResponse parses valid JSON and rejects malformed payloads', () => {
    const valid = validateArtistInsightsResponse(
      JSON.stringify({
        relationshipSummary: 'Active Indie Pop artist with an upcoming Studio A session.',
        engagementStatus: 'Active',
        engagementSummary: 'Has 1 upcoming booking and an active mixing project.',
        importantObservations: ['Upcoming session on Dec 12 in Studio A'],
        businessOpportunities: ['Mastering package after Monsoon Echoes EP mixing'],
        recommendedNextActions: ['Follow up on overdue invoice'],
        retentionConcerns: ['Overdue unpaid invoice of INR 12,000'],
        insufficientDataNotes: [],
      }),
      '2026-12-08T12:00:00.000Z'
    )

    assert.equal(valid.engagementStatus, 'Active')
    assert.equal(valid.recommendedNextActions.length, 1)

    const validEmail = validateFollowUpResponse(
      JSON.stringify({
        subject: 'Session Check-in',
        message: 'Hello Rohan & The Beats, checking in ahead of your Studio A session.',
        groundedNotes: ['Studio A booking'],
      }),
      'Email',
      'Professional'
    )
    assert.equal(validEmail.subject, 'Session Check-in')

    assert.throws(
      () =>
        validateArtistInsightsResponse(
          JSON.stringify({ relationshipSummary: 'ok', engagementStatus: 'InventedStatus' })
        ),
      /unsupported engagementStatus/
    )
  })

  test('validateCrmRecommendationsResponse rejects fabricated artists not in studio roster', () => {
    const roster = [{ id: ARTIST_1_ID, name: 'Rohan & The Beats' }]
    assert.throws(
      () =>
        validateCrmRecommendationsResponse(
          JSON.stringify({
            studioSummary: 'Good pipeline',
            recommendations: [
              {
                artistId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
                artistName: 'Hallucinated Band',
                category: 'Retention',
                reason: 'Test',
                supportingData: 'Test',
                suggestedAction: 'Test',
                priority: 'High',
              },
            ],
          }),
          roster
        ),
      /unknown artist/
    )
  })
})

describe('Artist CRM AI — Authenticated Service Isolation & Generation', () => {
  test('generates AI insights strictly scoped to selected artist and active studio', async () => {
    const mockDb = createMockSupabase(SAMPLE_TABLES)
    let capturedPrompt = ''

    const result = await generateArtistInsightsForStudio(
      mockDb,
      {
        userId: 'usr-owner-1',
        studioId: STUDIO_1_ID,
        studioName: 'Muzico Studios',
        role: 'owner',
      },
      ARTIST_1_ID,
      {
        now: () => new Date('2026-12-08T12:00:00.000Z'),
        generateAiJson: async (prompt) => {
          capturedPrompt = prompt
          return JSON.stringify({
            relationshipSummary: 'Rohan & The Beats is an active client with upcoming studio time.',
            engagementStatus: 'Active',
            engagementSummary: 'Booked Studio A and actively mixing Monsoon Echoes EP.',
            importantObservations: ['1 upcoming confirmed booking', '1 active mixing project'],
            businessOpportunities: ['Offer mastering follow-up once Monsoon Echoes EP reaches 100%'],
            recommendedNextActions: ['Send gentle reminder for overdue INR 12,000 invoice'],
            retentionConcerns: [],
            insufficientDataNotes: [],
          })
        },
      }
    )

    assert.equal(result.engagementStatus, 'Active')
    assert.ok(capturedPrompt.includes('Monsoon Echoes EP'))
    assert.ok(!capturedPrompt.includes('SoundWave Secret Band'))
    assert.ok(!capturedPrompt.includes('Confidential Studio 2 session'))

    // Assert every table query filtered by studio_id === STUDIO_1_ID
    for (const q of mockDb.queryLog) {
      assert.ok(
        q.filters.some(([c, v]) => c === 'studio_id' && v === STUDIO_1_ID),
        `Query on ${q.table} must filter by active studio_id`
      )
    }
  })

  test('blocks cross-studio artist access before invoking AI provider', async () => {
    const mockDb = createMockSupabase(SAMPLE_TABLES)
    let aiCalled = false

    await assert.rejects(
      () =>
        generateArtistInsightsForStudio(
          mockDb,
          {
            userId: 'usr-owner-1',
            studioId: STUDIO_1_ID,
            studioName: 'Muzico Studios',
            role: 'owner',
          },
          ARTIST_2_ID,
          {
            generateAiJson: async () => {
              aiCalled = true
              return '{}'
            },
          }
        ),
      (err) => err instanceof CrmHttpError && err.status === 404
    )

    assert.equal(aiCalled, false, 'AI provider must not be called for cross-studio artist ID')
  })

  test('rejects customer/artist role from invoking staff CRM AI', async () => {
    const mockDb = createMockSupabase(SAMPLE_TABLES)

    await assert.rejects(
      () =>
        generateArtistInsightsForStudio(
          mockDb,
          {
            userId: 'usr-cust-1',
            studioId: STUDIO_1_ID,
            studioName: 'Muzico Studios',
            role: 'artist',
          },
          ARTIST_1_ID
        ),
      (err) => err instanceof CrmHttpError && err.status === 403
    )
  })

  test('engineer role receives restricted invoice visibility in AI context', async () => {
    const mockDb = createMockSupabase(SAMPLE_TABLES)
    let capturedPrompt = ''

    await generateArtistInsightsForStudio(
      mockDb,
      {
        userId: 'usr-eng-1',
        studioId: STUDIO_1_ID,
        studioName: 'Muzico Studios',
        role: 'engineer',
      },
      ARTIST_1_ID,
      {
        generateAiJson: async (prompt) => {
          capturedPrompt = prompt
          return JSON.stringify({
            relationshipSummary: 'Active client in mixing.',
            engagementStatus: 'Active',
            engagementSummary: 'Upcoming session and active mixing project.',
            importantObservations: ['Monsoon Echoes EP at 65%'],
            businessOpportunities: [],
            recommendedNextActions: ['Confirm vocal mic setup ahead of Dec 12'],
            retentionConcerns: [],
            insufficientDataNotes: ['Invoice history restricted to Owner/Admin roles'],
          })
        },
      }
    )

    assert.equal(
      mockDb.queryLog.some((q) => q.table === 'invoices'),
      false,
      'Engineers must not query invoices table'
    )
    assert.ok(capturedPrompt.includes('"access": "restricted_by_role"'))
  })

  test('handles missing artist_interactions table gracefully without breaking insights', async () => {
    const mockDb = createMockSupabase(SAMPLE_TABLES, {
      missingTables: ['artist_interactions'],
    })

    const result = await generateArtistInsightsForStudio(
      mockDb,
      {
        userId: 'usr-owner-1',
        studioId: STUDIO_1_ID,
        studioName: 'Muzico Studios',
        role: 'owner',
      },
      ARTIST_EMPTY_ID,
      {
        generateAiJson: async () =>
          JSON.stringify({
            relationshipSummary: 'New inquiry with no sessions or projects yet.',
            engagementStatus: 'Insufficient Data',
            engagementSummary: 'Only initial artist record exists.',
            importantObservations: ['Artist status is new'],
            businessOpportunities: [],
            recommendedNextActions: ['Reach out to qualify project timeline'],
            retentionConcerns: [],
            insufficientDataNotes: ['No booking history recorded', 'Interaction timeline table not yet migrated'],
          }),
      }
    )

    assert.equal(result.engagementStatus, 'Insufficient Data')
    assert.ok(result.insufficientDataNotes.length >= 1)
  })

  test('generateArtistFollowUpForStudio handles WhatsApp & Email formatting and rejects invalid inputs', async () => {
    const mockDb = createMockSupabase(SAMPLE_TABLES)

    const whatsappDraft = await generateArtistFollowUpForStudio(
      mockDb,
      {
        userId: 'usr-admin-1',
        studioId: STUDIO_1_ID,
        studioName: 'Muzico Studios',
        role: 'admin',
      },
      ARTIST_1_ID,
      {
        purpose: 'Booking Check-in',
        context: 'Confirming vocal prep for Dec 12',
        tone: 'Friendly',
        channel: 'WhatsApp',
      },
      {
        generateAiJson: async () =>
          JSON.stringify({
            subject: 'Should be stripped for WhatsApp',
            message: 'Hey Rohan & The Beats! Looking forward to your Dec 12 Studio A session.',
            groundedNotes: ['Upcoming Studio A booking on Dec 12'],
          }),
      }
    )

    assert.equal(whatsappDraft.channel, 'WhatsApp')
    assert.equal(whatsappDraft.subject, null)
    assert.match(whatsappDraft.message, /Studio A/)

    await assert.rejects(
      () =>
        generateArtistFollowUpForStudio(
          mockDb,
          { userId: 'usr-admin-1', studioId: STUDIO_1_ID, studioName: 'Muzico Studios', role: 'admin' },
          ARTIST_1_ID,
          { purpose: 'Check-in', tone: 'Aggressive', channel: 'WhatsApp' }
        ),
      (err) => err instanceof CrmHttpError && err.status === 400
    )
  })

  test('follow-up grounding scenarios: zero bookings, completed, upcoming, no interactions, active project, unpaid invoices', async () => {
    const fixedNow = new Date('2026-12-08T12:00:00.000Z')
    const baseArtist = {
      id: ARTIST_EMPTY_ID,
      studio_id: STUDIO_1_ID,
      profile_id: null,
      name: 'Rock Echoes',
      genre: 'Rock',
      email: 'band@rockechoes.test',
      phone: '+91 98000 00001',
      status: 'new',
      created_at: '2026-12-07T10:00:00.000Z',
    }

    // 1. Artist with ZERO bookings, ZERO projects, ZERO interactions (New Inquiry)
    const zeroBookingsCtx = buildArtistCrmContext({
      studioName: 'Muzico Studios',
      artist: baseArtist,
      bookings: [],
      projects: [],
      invoices: [],
      canViewInvoices: true,
      interactions: [],
      now: fixedNow,
    })
    assert.equal(zeroBookingsCtx.relationshipStage, 'New Inquiry')
    assert.equal(zeroBookingsCtx.bookingSummary.upcomingConfirmedCount, 0)

    const zeroPrompt = buildFollowUpPrompt(zeroBookingsCtx, {
      purpose: 'Booking Check-in',
      tone: 'Friendly',
      channel: 'WhatsApp',
    })
    assert.match(zeroPrompt, /NEW INQUIRY STRATEGY/i)
    assert.match(zeroPrompt, /NEVER imply or mention an existing confirmed booking/i)
    assert.match(zeroPrompt, /NEVER reference previous calls, conversations/i)

    // Blocks exact real-world hallucination: "As you prepare for your upcoming rock sessions with us..."
    const badNewInquiryDraft = {
      subject: null,
      message: 'Hey Rock Echoes! As you prepare for your upcoming rock sessions with us, let us know if you need anything.',
    }
    const zeroCheck = validateFollowUpGrounding(badNewInquiryDraft, zeroBookingsCtx)
    assert.equal(zeroCheck.valid, false)
    assert.ok(zeroCheck.violations.some((v) => /0 upcoming bookings/i.test(v)))

    // Service automatically runs 1 corrective retry when draft fails grounding, returning clean intro
    const zeroDb = createMockSupabase({
      ...SAMPLE_TABLES,
      artists: [baseArtist],
      bookings: [],
      projects: [],
      invoices: [],
      artist_interactions: [],
    })
    let followUpCalls = 0
    const correctedDraft = await generateArtistFollowUpForStudio(
      zeroDb,
      { userId: 'usr-owner-1', studioId: STUDIO_1_ID, studioName: 'Muzico Studios', role: 'owner' },
      ARTIST_EMPTY_ID,
      { purpose: 'Booking Check-in', tone: 'Friendly', channel: 'WhatsApp' },
      {
        now: () => fixedNow,
        generateAiJson: async (prompt) => {
          followUpCalls++
          if (followUpCalls === 1) {
            return JSON.stringify({
              subject: null,
              message: 'As you prepare for your upcoming rock sessions with us, here is our check-in!',
              groundedNotes: [],
            })
          }
          assert.match(prompt, /CORRECTION REQUIRED/)
          return JSON.stringify({
            subject: null,
            message:
              'Hi Rock Echoes! Welcome to Muzico Studios. Whenever you are ready to discuss recording or production plans for your rock music, feel free to share what you have in mind.',
            groundedNotes: ['Artist name and Rock genre', 'New inquiry introduction'],
          })
        },
      }
    )
    assert.equal(followUpCalls, 2)
    assert.match(correctedDraft.message, /Welcome to Muzico Studios/)

    // Persistent ungrounded claims after corrective retry must fail closed (502)
    await assert.rejects(
      () =>
        generateArtistFollowUpForStudio(
          zeroDb,
          { userId: 'usr-admin-1', studioId: STUDIO_1_ID, studioName: 'Muzico Studios', role: 'admin' },
          ARTIST_EMPTY_ID,
          { purpose: 'Intro', tone: 'Professional', channel: 'WhatsApp' },
          {
            now: () => fixedNow,
            generateAiJson: async () =>
              JSON.stringify({
                subject: null,
                message: 'Following up on our last call about your upcoming rock sessions with a 20% discount!',
              }),
          }
        ),
      (err) => err instanceof CrmHttpError && err.status === 502
    )

    // 2. Artist with COMPLETED bookings (no upcoming, active status -> Existing Artist)
    const completedCtx = buildArtistCrmContext({
      studioName: 'Muzico Studios',
      artist: { ...baseArtist, status: 'active' },
      bookings: [
        {
          id: 'bk-past',
          start_time: '2026-11-20T10:00:00.000Z',
          end_time: '2026-11-20T14:00:00.000Z',
          status: 'completed',
          notes: 'Drum tracking',
          room_name: 'Studio A',
        },
      ],
      projects: [],
      invoices: [],
      canViewInvoices: true,
      interactions: [],
      now: fixedNow,
    })
    assert.equal(completedCtx.relationshipStage, 'Existing Artist')
    assert.equal(
      validateFollowUpGrounding(
        {
          subject: null,
          message: 'Hi Rock Echoes, hope your tracks from your previous session in Studio A are sounding great!',
        },
        completedCtx
      ).valid,
      true
    )
    assert.equal(
      validateFollowUpGrounding(
        {
          subject: null,
          message: 'Hi Rock Echoes, looking forward to your upcoming sessions next week!',
        },
        completedCtx
      ).valid,
      false
    )

    // 3. Artist with UPCOMING CONFIRMED booking
    const upcomingCtx = buildArtistCrmContext({
      studioName: 'Muzico Studios',
      artist: { ...baseArtist, status: 'active' },
      bookings: [
        {
          id: 'bk-up',
          start_time: '2026-12-15T10:00:00.000Z',
          end_time: '2026-12-15T14:00:00.000Z',
          status: 'confirmed',
          notes: 'Guitar tracking',
          room_name: 'Studio A',
        },
      ],
      projects: [],
      invoices: [],
      canViewInvoices: true,
      interactions: [],
      now: fixedNow,
    })
    assert.equal(upcomingCtx.relationshipStage, 'Upcoming Booking')
    assert.equal(upcomingCtx.bookingSummary.upcomingConfirmedCount, 1)
    assert.equal(
      validateFollowUpGrounding(
        {
          subject: null,
          message: 'Hi Rock Echoes, checking in ahead of your upcoming confirmed session in Studio A on Dec 15.',
        },
        upcomingCtx
      ).valid,
      true
    )

    // 4. Artist with NO interaction history -> prior conversation claims blocked
    assert.equal(
      validateFollowUpGrounding(
        {
          subject: null,
          message: 'Hi Rock Echoes, following up on our last call from earlier!',
        },
        upcomingCtx
      ).valid,
      false
    )

    // 5. Artist with an ACTIVE PROJECT (and zero bookings)
    const projectCtx = buildArtistCrmContext({
      studioName: 'Muzico Studios',
      artist: { ...baseArtist, status: 'active' },
      bookings: [],
      projects: [
        {
          id: 'prj-act',
          title: 'Thunder Road EP',
          type: 'Mixing',
          progress: 60,
          tracks: 5,
          deadline: '2026-12-22T00:00:00.000Z',
          status: 'mixing',
        },
      ],
      invoices: [],
      canViewInvoices: true,
      interactions: [],
      now: fixedNow,
    })
    assert.equal(projectCtx.relationshipStage, 'Active Project')
    const projectGuidance = buildFollowUpContextualGuidance(projectCtx)
    assert.ok(projectGuidance.contextualInstructions.some((i) => /ACTIVE PROJECT STRATEGY/i.test(i)))
    assert.equal(
      validateFollowUpGrounding(
        {
          subject: 'Thunder Road EP Update',
          message: 'Hi Rock Echoes, here is a quick update on your Thunder Road EP currently in mixing.',
        },
        projectCtx
      ).valid,
      true
    )

    // 6. Artist with UNPAID INVOICES (Owner/Admin sees unpaid; Engineer does not)
    const unpaidOwnerCtx = buildArtistCrmContext({
      studioName: 'Muzico Studios',
      artist: { ...baseArtist, status: 'active' },
      bookings: [],
      projects: [],
      invoices: [
        {
          id: 'inv-unp',
          amount: 15000,
          status: 'unpaid',
          due_date: '2026-12-05T00:00:00.000Z',
          created_at: '2026-11-28T00:00:00.000Z',
        },
      ],
      canViewInvoices: true,
      interactions: [],
      now: fixedNow,
    })
    const unpaidGuidance = buildFollowUpContextualGuidance(unpaidOwnerCtx)
    assert.ok(unpaidGuidance.contextualInstructions.some((i) => /INR 15000/i.test(i)))
    assert.equal(
      validateFollowUpGrounding(
        {
          subject: 'Invoice Reminder',
          message: 'Hi Rock Echoes, friendly reminder regarding your open invoice of INR 15,000.',
        },
        unpaidOwnerCtx
      ).valid,
      true
    )
    // Without invoice access (engineer / zero unpaid invoices), citing INR 15,000 must be blocked
    assert.equal(
      validateFollowUpGrounding(
        {
          subject: 'Invoice Reminder',
          message: 'Hi Rock Echoes, please settle your unpaid invoice of INR 15,000.',
        },
        zeroBookingsCtx
      ).valid,
      false
    )
  })

  test('generateStudioRecommendationsForStudio returns grounded recommendations and handles empty studio', async () => {
    const mockDb = createMockSupabase(SAMPLE_TABLES)
    const recResult = await generateStudioRecommendationsForStudio(
      mockDb,
      {
        userId: 'usr-owner-1',
        studioId: STUDIO_1_ID,
        studioName: 'Muzico Studios',
        role: 'owner',
      },
      {
        generateAiJson: async () =>
          JSON.stringify({
            studioSummary: '1 active client with overdue billing and 1 new inquiry.',
            recommendations: [
              {
                artistId: ARTIST_1_ID,
                artistName: 'Rohan & The Beats',
                category: 'Billing',
                reason: 'Has an unpaid invoice past due date while actively mixing.',
                supportingData: '1 unpaid invoice totaling INR 12,000 due 2026-12-01',
                suggestedAction: 'Send a polite Email payment reminder before Dec 12 session.',
                priority: 'High',
              },
            ],
            insufficientDataNotes: [],
          }),
      }
    )

    assert.equal(recResult.recommendations.length, 1)
    assert.equal(recResult.recommendations[0].priority, 'High')
    assert.equal(recResult.recommendations[0].artistName, 'Rohan & The Beats')

    const emptyDb = createMockSupabase({ ...SAMPLE_TABLES, artists: [] })
    const emptyRes = await generateStudioRecommendationsForStudio(emptyDb, {
      userId: 'usr-owner-1',
      studioId: STUDIO_1_ID,
      studioName: 'Muzico Studios',
      role: 'owner',
    })
    assert.equal(emptyRes.recommendations.length, 0)
    assert.ok(emptyRes.insufficientDataNotes.length > 0)
  })

  test('generateStudioRecommendationsForStudio degrades gracefully when artist_interactions migration is pending', async () => {
    const mockDb = createMockSupabase(SAMPLE_TABLES, {
      missingTables: ['artist_interactions'],
    })

    const recResult = await generateStudioRecommendationsForStudio(
      mockDb,
      {
        userId: 'usr-owner-1',
        studioId: STUDIO_1_ID,
        studioName: 'Muzico Studios',
        role: 'owner',
      },
      {
        generateAiJson: async () =>
          JSON.stringify({
            studioSummary: 'Recommendations generated without interaction timeline.',
            recommendations: [
              {
                artistId: ARTIST_EMPTY_ID,
                artistName: 'New Acoustic Inquiry',
                category: 'New Inquiry',
                reason: 'New artist record with zero bookings.',
                supportingData: 'status: new, 0 bookings',
                suggestedAction: 'Reach out to gather requirements.',
                priority: 'Medium',
              },
            ],
            insufficientDataNotes: ['Interaction history unavailable until migration is applied'],
          }),
      }
    )

    assert.equal(recResult.recommendations.length, 1)
    assert.equal(recResult.recommendations[0].artistName, 'New Acoustic Inquiry')
  })
})

describe('Artist CRM AI — Provider Error Handling & Security', () => {
  test('fails closed with AiProviderConfigError when GEMINI_API_KEY is missing', async () => {
    const original = process.env.GEMINI_API_KEY
    delete process.env.GEMINI_API_KEY
    try {
      await assert.rejects(
        () => generateGeminiJsonText({ prompt: 'test', apiKey: '' }),
        (err) => err instanceof AiProviderConfigError
      )
    } finally {
      if (original !== undefined) process.env.GEMINI_API_KEY = original
    }
  })

  test('detects temporary 503 overload and retries up to 2 times with exponential backoff + jitter', async () => {
    let attempts = 0
    const delays = []

    const text = await generateGeminiJsonText({
      prompt: 'test',
      apiKey: 'test-gemini-placeholder-key-000',
      baseBackoffMs: 100,
      maxBackoffMs: 1000,
      randomImpl: () => 0.5,
      sleepImpl: async (ms) => {
        delays.push(ms)
      },
      fetchImpl: async () => {
        attempts++
        if (attempts < 3) {
          return new Response(
            JSON.stringify({ error: { code: 503, message: 'High demand raw internal msg', status: 'UNAVAILABLE' } }),
            { status: 503, headers: { 'Content-Type': 'application/json' } }
          )
        }
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      },
    })

    assert.equal(text, '{"ok":true}')
    assert.equal(attempts, 3, 'Should succeed on 3rd attempt (1 initial + 2 retries)')
    assert.deepEqual(delays, [125, 250], 'Exponential backoff with 0.5*0.5 jitter applied')

    // Exhaust all 2 retries on persistent 503
    let failAttempts = 0
    await assert.rejects(
      () =>
        generateGeminiJsonText({
          prompt: 'test',
          apiKey: 'test-gemini-placeholder-key-000',
          baseBackoffMs: 10,
          sleepImpl: async () => {},
          fetchImpl: async () => {
            failAttempts++
            return new Response(
              JSON.stringify({ error: { message: 'Model overloaded raw stack detail test-gemini-placeholder-key-000' } }),
              { status: 503, headers: { 'Content-Type': 'application/json' } }
            )
          },
        }),
      (err) =>
        err instanceof AiProviderUpstreamError &&
        err.statusCode === 503 &&
        err.errorCode === 'SERVICE_OVERLOADED' &&
        err.retryable === true &&
        !err.message.includes('raw stack') &&
        !err.message.includes('test-gemini-placeholder-key-000') &&
        /high demand/i.test(err.message)
    )
    assert.equal(failAttempts, 3, 'Must enforce max 2 retries (3 total attempts)')
  })

  test('detects transient 429 rate limit vs exhausted quota and respects Retry-After header', async () => {
    // 1. Transient 429 rate limit with Retry-After: 2 seconds
    let rateAttempts = 0
    const rateDelays = []
    await assert.rejects(
      () =>
        generateGeminiJsonText({
          prompt: 'test',
          apiKey: 'test-gemini-placeholder-key-000',
          baseBackoffMs: 50,
          maxBackoffMs: 5000,
          maxRetryAfterMs: 5000,
          randomImpl: () => 0,
          sleepImpl: async (ms) => {
            rateDelays.push(ms)
          },
          fetchImpl: async () => {
            rateAttempts++
            return new Response(
              JSON.stringify({ error: { code: 429, message: 'Rate limit exceeded per minute', status: 'RESOURCE_EXHAUSTED' } }),
              {
                status: 429,
                headers: { 'Content-Type': 'application/json', 'Retry-After': '2' },
              }
            )
          },
        }),
      (err) =>
        err instanceof AiProviderUpstreamError &&
        err.statusCode === 429 &&
        err.errorCode === 'RATE_LIMITED' &&
        err.retryable === true
    )
    assert.equal(rateAttempts, 3)
    assert.deepEqual(rateDelays, [2000, 2000], 'Retry-After: 2 header must override shorter backoff')

    // 2. HTTP-date Retry-After parsing helper check
    const nowMs = Date.parse('2026-12-08T12:00:00.000Z')
    assert.equal(parseRetryAfterHeaderMs('3', nowMs), 3000)
    assert.equal(parseRetryAfterHeaderMs('Tue, 08 Dec 2026 12:00:05 GMT', nowMs), 5000)
    assert.ok(computeRetryDelayMs({ attempt: 1, baseBackoffMs: 100, maxBackoffMs: 1000, randomFn: () => 1 }) === 300)

    // 3. Exhausted quota (429 RESOURCE_EXHAUSTED + exceeded your current quota) -> NO retries, clear quota message
    let quotaAttempts = 0
    await assert.rejects(
      () =>
        generateGeminiJsonText({
          prompt: 'test',
          apiKey: 'test-gemini-placeholder-key-000',
          sleepImpl: async () => {},
          fetchImpl: async () => {
            quotaAttempts++
            return new Response(
              JSON.stringify({
                error: {
                  code: 429,
                  status: 'RESOURCE_EXHAUSTED',
                  message: 'You exceeded your current quota, please check your plan and billing details.',
                },
              }),
              { status: 429, headers: { 'Content-Type': 'application/json' } }
            )
          },
        }),
      (err) =>
        err instanceof AiProviderUpstreamError &&
        err.statusCode === 429 &&
        err.errorCode === 'QUOTA_EXHAUSTED' &&
        err.retryable === false &&
        /quota is currently exhausted/i.test(err.message) &&
        !err.message.includes('test-gemini-placeholder-key-000')
    )
    assert.equal(quotaAttempts, 1, 'Exhausted quota must not retry')
  })

  test('does not retry invalid API key, unsupported model, or malformed 400 requests and hides raw errors', async () => {
    for (const scenario of [
      {
        name: 'invalid API key (401)',
        status: 401,
        body: { error: { message: 'API key not valid: test-gemini-placeholder-key-000' } },
        expectedCode: 'AUTH_ERROR',
      },
      {
        name: 'unsupported model (404)',
        status: 404,
        body: { error: { message: 'models/gemini-bad is not found for API version v1beta' } },
        expectedCode: 'UNSUPPORTED_MODEL',
      },
      {
        name: 'malformed request (400)',
        status: 400,
        body: { error: { message: 'Invalid JSON payload received at contents[0]' } },
        expectedCode: 'MALFORMED_REQUEST',
      },
    ]) {
      let attempts = 0
      await assert.rejects(
        () =>
          generateGeminiJsonText({
            prompt: 'test',
            apiKey: 'test-gemini-placeholder-key-000',
            sleepImpl: async () => {
              throw new Error(`Unexpected retry sleep for ${scenario.name}`)
            },
            fetchImpl: async () => {
              attempts++
              return new Response(JSON.stringify(scenario.body), {
                status: scenario.status,
                headers: { 'Content-Type': 'application/json' },
              })
            },
          }),
        (err) =>
          err instanceof AiProviderUpstreamError &&
          err.errorCode === scenario.expectedCode &&
          err.retryable === false &&
          !err.message.includes('test-gemini-placeholder-key-000') &&
          !err.message.includes('models/gemini-bad') &&
          !err.message.includes('contents[0]')
      )
      assert.equal(attempts, 1, `Must not retry ${scenario.name}`)
    }
  })

  test('prevents duplicate simultaneous AI requests while allowing subsequent retries', async () => {
    const mockDb = createMockSupabase(SAMPLE_TABLES)
    let aiCallCount = 0
    let releaseFirstCall
    const firstCallGate = new Promise((resolve) => {
      releaseFirstCall = resolve
    })

    const session = {
      userId: 'usr-owner-1',
      studioId: STUDIO_1_ID,
      studioName: 'Muzico Studios',
      role: 'owner',
    }

    const aiImpl = async () => {
      aiCallCount++
      await firstCallGate
      return JSON.stringify({
        relationshipSummary: 'Active client.',
        engagementStatus: 'Active',
        engagementSummary: 'Booked session and active mixing project.',
        importantObservations: ['Upcoming booking'],
        businessOpportunities: [],
        recommendedNextActions: ['Follow up'],
        retentionConcerns: [],
        insufficientDataNotes: [],
      })
    }

    const p1 = generateArtistInsightsForStudio(mockDb, session, ARTIST_1_ID, { generateAiJson: aiImpl })
    const p2 = generateArtistInsightsForStudio(mockDb, session, ARTIST_1_ID, { generateAiJson: aiImpl })

    releaseFirstCall()
    const [r1, r2] = await Promise.all([p1, p2])
    assert.equal(aiCallCount, 1, 'Simultaneous identical requests must coalesce into 1 AI call')
    assert.equal(r1.engagementStatus, 'Active')
    assert.equal(r2.engagementStatus, 'Active')

    // Subsequent sequential retry executes a fresh AI call
    await generateArtistInsightsForStudio(mockDb, session, ARTIST_1_ID, {
      generateAiJson: async () => {
        aiCallCount++
        return JSON.stringify({
          relationshipSummary: 'Updated analysis.',
          engagementStatus: 'Active',
          engagementSummary: 'Booked session and active mixing project.',
          importantObservations: ['Upcoming booking'],
          businessOpportunities: [],
          recommendedNextActions: ['Follow up'],
          retentionConcerns: [],
          insufficientDataNotes: [],
        })
      },
    })
    assert.equal(aiCallCount, 2, 'Subsequent retry after completion must run a fresh request')
  })

  test('AI failure maps cleanly to 502/503/429 CrmHttpError with sanitized metadata', async () => {
    const mockDb = createMockSupabase(SAMPLE_TABLES)
    await assert.rejects(
      () =>
        generateArtistInsightsForStudio(
          mockDb,
          { userId: 'usr-owner-1', studioId: STUDIO_1_ID, studioName: 'Muzico Studios', role: 'owner' },
          ARTIST_1_ID,
          {
            generateAiJson: async () => {
              throw new AiProviderUpstreamError('Rate limit reached', 429, 'RATE_LIMITED', true)
            },
          }
        ),
      (err) =>
        err instanceof CrmHttpError &&
        err.status === 429 &&
        err.errorCode === 'RATE_LIMITED' &&
        err.retryable === true
    )

    await assert.rejects(
      () =>
        generateArtistInsightsForStudio(
          mockDb,
          { userId: 'usr-owner-1', studioId: STUDIO_1_ID, studioName: 'Muzico Studios', role: 'owner' },
          ARTIST_1_ID,
          {
            generateAiJson: async () => 'NOT VALID JSON',
          }
        ),
      (err) => err instanceof CrmHttpError && err.status === 502 && err.errorCode === 'INVALID_RESPONSE'
    )
  })
})

describe('Artist Interaction History — SQL Constraints, Triggers, Cascades & RLS Engine', () => {
  const VALID_INTERACTION_TYPES = ['call', 'meeting', 'whatsapp', 'email', 'note']
  const STAFF_ROLES = ['owner', 'admin', 'engineer']

  /**
   * Simulates the exact PostgreSQL schema contracts across init_schema.sql,
   * 20261120160000_customer_portal_access_requests_and_rls.sql, and
   * 20261208120000_create_artist_interactions.sql.
   */
  function createPostgresCrmEngine() {
    const state = {
      authUsers: [
        { id: 'usr-owner-1' },
        { id: 'usr-admin-1' },
        { id: 'usr-eng-1a' },
        { id: 'usr-eng-1b' },
        { id: 'usr-owner-2' },
        { id: 'usr-legacy-artist' },
        { id: 'usr-customer-1' },
      ],
      studios: [
        { id: STUDIO_1_ID, name: 'Muzico Studios' },
        { id: STUDIO_2_ID, name: 'SoundWave Labs' },
      ],
      studioMemberships: [
        { studio_id: STUDIO_1_ID, user_id: 'usr-owner-1', role: 'owner' },
        { studio_id: STUDIO_1_ID, user_id: 'usr-admin-1', role: 'admin' },
        { studio_id: STUDIO_1_ID, user_id: 'usr-eng-1a', role: 'engineer' },
        { studio_id: STUDIO_1_ID, user_id: 'usr-eng-1b', role: 'engineer' },
        { studio_id: STUDIO_2_ID, user_id: 'usr-owner-2', role: 'owner' },
        { studio_id: STUDIO_1_ID, user_id: 'usr-legacy-artist', role: 'artist' },
      ],
      artists: [
        { id: ARTIST_1_ID, studio_id: STUDIO_1_ID, profile_id: 'usr-customer-1', name: 'Rohan' },
        { id: ARTIST_EMPTY_ID, studio_id: STUDIO_1_ID, profile_id: null, name: 'Unbilled Lead' },
        { id: ARTIST_2_ID, studio_id: STUDIO_2_ID, profile_id: null, name: 'Studio 2 Artist' },
      ],
      bookings: [{ id: 'bk-empty-1', studio_id: STUDIO_1_ID, artist_id: ARTIST_EMPTY_ID }],
      projects: [{ id: 'prj-empty-1', studio_id: STUDIO_1_ID, artist_id: ARTIST_EMPTY_ID }],
      invoices: [{ id: 'inv-1', studio_id: STUDIO_1_ID, artist_id: ARTIST_1_ID, amount: 12000 }],
      artistInteractions: [
        {
          id: 'int-eng-1a',
          studio_id: STUDIO_1_ID,
          artist_id: ARTIST_1_ID,
          interaction_type: 'call',
          notes: 'Initial mic setup discussion',
          follow_up_date: '2026-12-10',
          created_by: 'usr-eng-1a',
          created_at: '2026-12-01T10:00:00.000Z',
          updated_at: '2026-12-01T10:00:00.000Z',
        },
        {
          id: 'int-unbilled',
          studio_id: STUDIO_1_ID,
          artist_id: ARTIST_EMPTY_ID,
          interaction_type: 'note',
          notes: 'Inquiry logged before billing',
          follow_up_date: null,
          created_by: 'usr-owner-1',
          created_at: '2026-12-02T10:00:00.000Z',
          updated_at: '2026-12-02T10:00:00.000Z',
        },
        {
          id: 'int-studio-2',
          studio_id: STUDIO_2_ID,
          artist_id: ARTIST_2_ID,
          interaction_type: 'email',
          notes: 'Studio 2 confidential quote',
          follow_up_date: null,
          created_by: 'usr-owner-2',
          created_at: '2026-12-03T10:00:00.000Z',
          updated_at: '2026-12-03T10:00:00.000Z',
        },
      ],
    }

    const hasRoleOnStudio = (uid, studioId, roles) =>
      state.studioMemberships.some(
        (m) => m.user_id === uid && m.studio_id === studioId && roles.includes(m.role)
      )

    const beforeUpdateTrigger = (oldRow, newRow) => {
      if (
        newRow.id !== oldRow.id ||
        newRow.studio_id !== oldRow.studio_id ||
        newRow.artist_id !== oldRow.artist_id ||
        newRow.created_by !== oldRow.created_by ||
        newRow.created_at !== oldRow.created_at
      ) {
        const err = new Error('artist_interactions identity and ownership fields are immutable')
        err.code = 'P0001'
        throw err
      }
      return { ...newRow, updated_at: '2026-12-08T13:00:00.000Z' }
    }

    return {
      state,
      selectInteractions(uid) {
        if (!uid) return []
        return state.artistInteractions.filter((row) =>
          hasRoleOnStudio(uid, row.studio_id, STAFF_ROLES)
        )
      },
      insertInteraction(uid, row) {
        // 1. RLS WITH CHECK
        if (!uid || row.created_by !== uid || !hasRoleOnStudio(uid, row.studio_id, STAFF_ROLES)) {
          throw new Error('42501: new row violates row-level security policy for table "artist_interactions"')
        }
        // 2. CHECK constraints
        if (!VALID_INTERACTION_TYPES.includes(row.interaction_type)) {
          throw new Error('23514: violates check constraint interaction_type')
        }
        if (!row.notes || row.notes.trim().length === 0) {
          throw new Error('23514: violates check constraint notes non-empty')
        }
        // 3. Studio FK
        if (!state.studios.some((s) => s.id === row.studio_id)) {
          throw new Error('23503: violates foreign key constraint studio_id')
        }
        // 4. Composite FK (studio_id, artist_id) -> public.artists(studio_id, id) [artists_studio_id_id_key]
        const artistMatch = state.artists.some(
          (a) => a.studio_id === row.studio_id && a.id === row.artist_id
        )
        if (!artistMatch) {
          throw new Error(
            '23503: insert or update on table "artist_interactions" violates foreign key constraint "fk_artist_interactions_artist"'
          )
        }
        const inserted = {
          id: row.id || `int-${state.artistInteractions.length + 1}`,
          studio_id: row.studio_id,
          artist_id: row.artist_id,
          interaction_type: row.interaction_type,
          notes: row.notes,
          follow_up_date: row.follow_up_date ?? null,
          created_by: row.created_by,
          created_at: row.created_at || '2026-12-08T12:00:00.000Z',
          updated_at: row.updated_at || '2026-12-08T12:00:00.000Z',
        }
        state.artistInteractions.push(inserted)
        return inserted
      },
      updateInteraction(uid, interactionId, patch) {
        const idx = state.artistInteractions.findIndex((r) => r.id === interactionId)
        if (idx === -1) return null
        const oldRow = state.artistInteractions[idx]

        // RLS USING
        if (!uid || !hasRoleOnStudio(uid, oldRow.studio_id, STAFF_ROLES)) {
          return null
        }

        const candidate = { ...oldRow, ...patch }

        // BEFORE UPDATE immutability trigger
        const updatedRow = beforeUpdateTrigger(oldRow, candidate)

        // RLS WITH CHECK
        if (!hasRoleOnStudio(uid, updatedRow.studio_id, STAFF_ROLES)) {
          throw new Error('42501: new row violates row-level security policy for table "artist_interactions"')
        }

        state.artistInteractions[idx] = updatedRow
        return updatedRow
      },
      deleteInteraction(uid, interactionId) {
        const idx = state.artistInteractions.findIndex((r) => r.id === interactionId)
        if (idx === -1) return false
        const row = state.artistInteractions[idx]
        const canDelete =
          hasRoleOnStudio(uid, row.studio_id, ['owner', 'admin']) ||
          (row.created_by === uid && hasRoleOnStudio(uid, row.studio_id, ['engineer']))

        if (!canDelete) return false
        state.artistInteractions.splice(idx, 1)
        return true
      },
      deleteAuthUser(userId) {
        // Because artist_interactions.created_by intentionally has NO FK ON DELETE SET NULL,
        // deleting an auth.users row does NOT issue an UPDATE setting created_by = NULL
        // and therefore never conflicts with tr_prevent_immutable_artist_interaction_updates.
        state.studioMemberships = state.studioMemberships.filter((m) => m.user_id !== userId)
        state.artists = state.artists.map((a) =>
          a.profile_id === userId ? { ...a, profile_id: null } : a
        )
        state.authUsers = state.authUsers.filter((u) => u.id !== userId)
      },
      deleteArtist(uid, studioId, artistId) {
        if (!hasRoleOnStudio(uid, studioId, STAFF_ROLES)) {
          throw new Error('42501: forbidden')
        }
        const artistIdx = state.artists.findIndex(
          (a) => a.id === artistId && a.studio_id === studioId
        )
        if (artistIdx === -1) return false

        // fk_invoice_artist ON DELETE RESTRICT
        if (state.invoices.some((inv) => inv.studio_id === studioId && inv.artist_id === artistId)) {
          throw new Error(
            '23503: update or delete on table "artists" violates foreign key constraint "fk_invoice_artist"'
          )
        }

        // ON DELETE CASCADE on bookings, projects, and artist_interactions
        // Note: SQL DELETE cascade does NOT invoke BEFORE UPDATE trigger on artist_interactions
        state.bookings = state.bookings.filter(
          (b) => !(b.studio_id === studioId && b.artist_id === artistId)
        )
        state.projects = state.projects.filter(
          (p) => !(p.studio_id === studioId && p.artist_id === artistId)
        )
        state.artistInteractions = state.artistInteractions.filter(
          (i) => !(i.studio_id === studioId && i.artist_id === artistId)
        )
        state.artists.splice(artistIdx, 1)
        return true
      },
    }
  }

  test('migration omits auth.users FK on created_by and keeps valid composite FK to artists(studio_id, id)', () => {
    const sqlPath = path.join(
      process.cwd(),
      'supabase/migrations/20261208120000_create_artist_interactions.sql'
    )
    const sql = fs.readFileSync(sqlPath, 'utf8')

    // Ensure created_by does NOT reference auth.users with ON DELETE SET NULL
    assert.doesNotMatch(sql, /created_by\s+uuid\s+REFERENCES\s+auth\.users/i)
    assert.match(sql, /\n\s*created_by uuid,\s*\n/)
    // Ensure composite FK references existing artists_studio_id_id_key without duplicate UNIQUE
    assert.match(
      sql,
      /CONSTRAINT fk_artist_interactions_artist\s+FOREIGN KEY \(studio_id, artist_id\)\s+REFERENCES public\.artists\(studio_id, id\)\s+ON DELETE CASCADE/
    )
    assert.doesNotMatch(sql, /ALTER TABLE public\.artists\s+ADD CONSTRAINT/i)
  })

  test('created_by immutability trigger blocks ownership/identity mutation while permitting content updates', () => {
    const db = createPostgresCrmEngine()

    // Valid content update succeeds and advances updated_at
    const updated = db.updateInteraction('usr-eng-1a', 'int-eng-1a', {
      notes: 'Updated mic checklist',
      follow_up_date: '2026-12-11',
    })
    assert.equal(updated.notes, 'Updated mic checklist')
    assert.equal(updated.created_by, 'usr-eng-1a')
    assert.notEqual(updated.updated_at, '2026-12-01T10:00:00.000Z')

    // Mutating created_by, studio_id, artist_id, or created_at fails with P0001
    for (const badPatch of [
      { created_by: null },
      { created_by: 'usr-owner-1' },
      { studio_id: STUDIO_2_ID },
      { artist_id: ARTIST_EMPTY_ID },
      { created_at: '2020-01-01T00:00:00.000Z' },
    ]) {
      assert.throws(
        () => db.updateInteraction('usr-owner-1', 'int-eng-1a', badPatch),
        (err) => err.code === 'P0001'
      )
    }
  })

  test('auth user deletion succeeds and retains historical created_by identifier', () => {
    const db = createPostgresCrmEngine()

    // Deleting usr-eng-1a from auth.users must not throw P0001 or blank created_by
    db.deleteAuthUser('usr-eng-1a')

    assert.equal(db.state.authUsers.some((u) => u.id === 'usr-eng-1a'), false)
    const ownerVisible = db.selectInteractions('usr-owner-1')
    const retained = ownerVisible.find((r) => r.id === 'int-eng-1a')
    assert.ok(retained, 'Historical interaction must remain intact after creator user deletion')
    assert.equal(retained.created_by, 'usr-eng-1a', 'Historical creator ID must be preserved')

    // Studio owner can still update or delete that historical interaction
    const edited = db.updateInteraction('usr-owner-1', 'int-eng-1a', {
      notes: 'Archived engineer note verified by owner',
    })
    assert.equal(edited.created_by, 'usr-eng-1a')
    assert.equal(db.deleteInteraction('usr-owner-1', 'int-eng-1a'), true)
  })

  test('composite foreign key rejects cross-tenant (studio_id, artist_id) pairing', () => {
    const db = createPostgresCrmEngine()

    // Studio 1 owner tries inserting an interaction in Studio 1 referencing Studio 2 artist_id
    assert.throws(
      () =>
        db.insertInteraction('usr-owner-1', {
          studio_id: STUDIO_1_ID,
          artist_id: ARTIST_2_ID,
          interaction_type: 'call',
          notes: 'Cross-tenant artist spoof attempt',
          created_by: 'usr-owner-1',
        }),
      /fk_artist_interactions_artist/
    )

    // Matching (STUDIO_1_ID, ARTIST_1_ID) succeeds
    const okRow = db.insertInteraction('usr-owner-1', {
      studio_id: STUDIO_1_ID,
      artist_id: ARTIST_1_ID,
      interaction_type: 'whatsapp',
      notes: 'Confirmed studio arrival time',
      follow_up_date: '2026-12-12',
      created_by: 'usr-owner-1',
    })
    assert.equal(okRow.artist_id, ARTIST_1_ID)
  })

  test('staff-only RLS enforces cross-studio isolation and blocks all customer access', () => {
    const db = createPostgresCrmEngine()

    // Studio 1 staff see ONLY Studio 1 interactions
    const studio1Rows = db.selectInteractions('usr-admin-1')
    assert.equal(studio1Rows.length, 2)
    assert.ok(studio1Rows.every((r) => r.studio_id === STUDIO_1_ID))

    // Studio 2 owner sees ONLY Studio 2 interactions
    const studio2Rows = db.selectInteractions('usr-owner-2')
    assert.equal(studio2Rows.length, 1)
    assert.equal(studio2Rows[0].id, 'int-studio-2')

    // External portal customer (no membership) and legacy 'artist' membership see ZERO rows & cannot mutate
    assert.deepEqual(db.selectInteractions('usr-customer-1'), [])
    assert.deepEqual(db.selectInteractions('usr-legacy-artist'), [])
    assert.equal(db.updateInteraction('usr-customer-1', 'int-eng-1a', { notes: 'hack' }), null)
    assert.equal(db.deleteInteraction('usr-customer-1', 'int-eng-1a'), false)
    assert.equal(db.deleteInteraction('usr-legacy-artist', 'int-eng-1a'), false)

    for (const nonStaffUid of ['usr-customer-1', 'usr-legacy-artist']) {
      assert.throws(
        () =>
          db.insertInteraction(nonStaffUid, {
            studio_id: STUDIO_1_ID,
            artist_id: ARTIST_1_ID,
            interaction_type: 'note',
            notes: 'Unauthorized note',
            created_by: nonStaffUid,
          }),
        /42501/
      )
    }

    // Staff cannot spoof created_by as another staff member
    assert.throws(
      () =>
        db.insertInteraction('usr-eng-1b', {
          studio_id: STUDIO_1_ID,
          artist_id: ARTIST_1_ID,
          interaction_type: 'note',
          notes: 'Spoofing creator',
          created_by: 'usr-owner-1',
        }),
      /42501/
    )
  })

  test('engineer deletion is scoped to own records while owner/admin can delete any studio interaction', () => {
    const db = createPostgresCrmEngine()

    // Engineer 1b cannot delete Engineer 1a's or Owner's interaction
    assert.equal(db.deleteInteraction('usr-eng-1b', 'int-eng-1a'), false)
    assert.equal(db.deleteInteraction('usr-eng-1b', 'int-unbilled'), false)

    // Engineer 1a CAN delete their own interaction
    assert.equal(db.deleteInteraction('usr-eng-1a', 'int-eng-1a'), true)

    // Owner/Admin CANNOT delete Studio 2 interaction, CAN delete any Studio 1 interaction
    assert.equal(db.deleteInteraction('usr-admin-1', 'int-studio-2'), false)
    assert.equal(db.deleteInteraction('usr-admin-1', 'int-unbilled'), true)
  })

  test('artist deletion cascades interactions for unbilled artists while invoice RESTRICT protects billed history', () => {
    const db = createPostgresCrmEngine()

    // Billed artist (ARTIST_1_ID has invoice inv-1) is blocked by fk_invoice_artist RESTRICT -> preserves interactions
    assert.throws(
      () => db.deleteArtist('usr-owner-1', STUDIO_1_ID, ARTIST_1_ID),
      /fk_invoice_artist/
    )
    assert.ok(db.state.artistInteractions.some((i) => i.artist_id === ARTIST_1_ID))

    // Unbilled artist (ARTIST_EMPTY_ID) deletes cleanly and cascades its bookings, projects, and interactions
    assert.equal(db.deleteArtist('usr-owner-1', STUDIO_1_ID, ARTIST_EMPTY_ID), true)
    assert.equal(db.state.artists.some((a) => a.id === ARTIST_EMPTY_ID), false)
    assert.equal(db.state.artistInteractions.some((i) => i.artist_id === ARTIST_EMPTY_ID), false)
  })
})
