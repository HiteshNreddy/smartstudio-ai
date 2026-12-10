'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createServerSupabaseClient } from '@/lib/supabase/server'

export async function registerCustomer(formData: FormData) {
  const email = (formData.get('email') as string)?.trim()
  const password = formData.get('password') as string
  const fullName = (formData.get('fullName') as string)?.trim()
  const stageName = (formData.get('stageName') as string)?.trim() || fullName
  const genre = (formData.get('genre') as string)?.trim() || null
  const phone = (formData.get('phone') as string)?.trim() || null

  if (!email || !password || !fullName) {
    redirect('/register?error=Name%2C+email%2C+and+password+are+required.')
  }

  if (password.length < 6) {
    redirect('/register?error=Password+must+be+at+least+6+characters.')
  }

  let supabase
  try {
    supabase = await createServerSupabaseClient()
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Database connection error'
    redirect(`/register?error=${encodeURIComponent(msg)}`)
  }

  // 1. Sign up user in Supabase Auth as client applicant (NEVER creates studio_memberships).
  // Metadata carries intake details cleanly across email-verification flows.
  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        stage_name: stageName,
        genre,
        phone,
        applicant_role: 'artist',
      },
    },
  })

  if (authError) {
    const lower = authError.message.toLowerCase()
    if (lower.includes('already registered') || lower.includes('already exists')) {
      redirect(
        `/login?email=${encodeURIComponent(
          email
        )}&message=${encodeURIComponent(
          'An account with this email already exists. Please sign in to check your studio access status.'
        )}`
      )
    }
    redirect(`/register?error=${encodeURIComponent(authError.message)}`)
  }

  const userId = authData.user?.id
  if (!userId) {
    redirect('/login?message=Registration+received.+Please+check+your+email+to+confirm+your+account.')
  }

  // 2. If email confirmation is disabled and a session is immediately active,
  // call the hardened SECURITY DEFINER registration RPC (avoids studios RLS deadlock).
  if (authData.session) {
    const { error: rpcError } = await supabase.rpc('register_customer_access_request', {
      p_requested_artist_name: stageName,
      p_genre: genre,
      p_phone: phone,
      p_notes: `Public artist registration for ${fullName} (${email})`,
    })

    if (rpcError) {
      // Graceful fallback only if migration 20261209120000 is not yet applied
      const isMissingRpc =
        rpcError.code === '42883' ||
        rpcError.message?.toLowerCase().includes('register_customer_access_request')

      if (isMissingRpc) {
        const { data: studios } = await supabase
          .from('studios')
          .select('id')
          .order('created_at', { ascending: true })
          .limit(1)

        const studioId = studios?.[0]?.id
        if (studioId) {
          await supabase.from('studio_access_requests').insert({
            studio_id: studioId,
            user_id: userId,
            requested_artist_name: stageName,
            genre,
            phone,
            status: 'pending',
            notes: `Public artist registration for ${fullName} (${email})`,
          })
        }
      } else {
        redirect(`/customer?error=${encodeURIComponent(rpcError.message)}`)
      }
    }

    revalidatePath('/', 'layout')
    redirect('/customer')
  }

  revalidatePath('/', 'layout')
  redirect(
    '/login?message=Registration+submitted.+Confirm+your+email+and+sign+in+to+submit+your+artist+access+request+for+review.'
  )
}
