// Pages serves the player independently of the inference service.
export async function onRequestPost({ request, env }) {
  if (!env.KEYFALL_API) return Response.json({error:'Analysis server is not configured.'},{status:503})
  if (request.headers.get('X-Keyfall') !== '1') return new Response(null,{status:403})
  const size=Number(request.headers.get('Content-Length'))
  if (!size || size>100*1024*1024) return Response.json({error:'Choose a file under 100 MB.'},{status:413})
  return fetch(new URL('/analyze',env.KEYFALL_API), {
    method:'POST', body:request.body, redirect:'error',
    headers:{'X-Keyfall':'1','Content-Type':request.headers.get('Content-Type') || 'application/octet-stream'}
  })
}
