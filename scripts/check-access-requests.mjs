import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://nwgkrrgqyrsqskdzcoel.supabase.co'
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_0fXy-VdYNt3Xa1XG39Oc7w_dNf-8fcJ'

const supabase = createClient(supabaseUrl, supabaseAnonKey)

async function checkAccessRequests() {
  const { data, error } = await supabase.from('studio_access_requests').select('id').limit(1)
  console.log('studio_access_requests check:', { data, error: error?.message, code: error?.code })
}

checkAccessRequests()
