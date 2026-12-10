const url = 'https://nwgkrrgqyrsqskdzcoel.supabase.co/rest/v1/'
const apiKey = 'sb_publishable_0fXy-VdYNt3Xa1XG39Oc7w_dNf-8fcJ'

async function getOpenApi() {
  const res = await fetch(url, {
    headers: {
      apikey: apiKey,
    },
  })
  const spec = await res.json()
  console.log('API Title:', spec.info?.title)
  console.log('Available Tables / Endpoints in schema cache:')
  const paths = Object.keys(spec.paths || {}).filter(p => !p.startsWith('/rpc/'))
  console.log(paths)
  const rpcs = Object.keys(spec.paths || {}).filter(p => p.startsWith('/rpc/'))
  console.log('Available RPCs:', rpcs)
}

getOpenApi()
