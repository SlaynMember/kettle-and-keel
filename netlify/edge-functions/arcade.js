// Will's Arcade grants a launch by signed form POST. No password or private key here.
const arcade = 'https://will-patterson-arcade.alluvium-7416.chatgpt.site'
const host = 'kettle-and-keel.netlify.app'
const entry = arcade + '/play/keel'
const publicKey = {
  kty: 'EC',
  x: 'jBMdOZ57Vizv6GFLi_5A-rVagdMsNopE52qWHEHU33c',
  y: '9ZTPN3AjSfuRoaolYTGZqJqa9EtKqngU81kvxLZLG_E',
  crv: 'P-256',
}
const baseHeaders = {
  'Cache-Control': 'private, no-store',
  'Netlify-CDN-Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
}
const flags = '; Path=/; HttpOnly; Secure; SameSite=Lax'
const issue = (value, ttl) => '__Host-game=' + value + '; Max-Age=' + ttl + flags
const go = (location, cookie) =>
  new Response(null, {
    status: 303,
    headers: { ...baseHeaders, Location: location, ...(cookie ? { 'Set-Cookie': cookie } : {}) },
  })
const deny = () =>
  new Response('Open this game through Will’s Arcade.', { status: 403, headers: baseHeaders })
async function verify(ticket, now) {
  const m = /^(\d{10})\.(\d{10})\.([a-f0-9]{128})$/.exec(ticket)
  if (!m || +m[1] > now + 5 || +m[2] <= now || +m[2] - m[1] > 28800) return false
  const key = await crypto.subtle.importKey('jwk', publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'verify',
  ])
  const bytes = Uint8Array.from(m[3].match(/../g), (v) => parseInt(v, 16))
  return crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    bytes,
    new TextEncoder().encode(host + '.' + m[1] + '.' + m[2]),
  )
}
export default async function gate(req, ctx) {
  const url = new URL(req.url),
    now = Math.floor(Date.now() / 1000)
  if (url.hostname !== host) return ctx.next() // Preview origins retain their existing access policy.
  if (req.method === 'POST' && url.pathname === '/arcade-entry') {
    if (
      req.headers.get('origin') !== arcade ||
      !req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')
    )
      return deny()
    if (!req.body) return deny()
    let data = ''
    for await (const chunk of req.body) {
      if (data.length + chunk.length > 320) return deny()
      data += new TextDecoder().decode(chunk)
    }
    const ticket = new URLSearchParams(data).get('ticket') || ''
    if (!(await verify(ticket, now)) || now - Number(ticket.split('.')[0]) > 45) return deny()
    return go('/', issue('start.' + ticket, Number(ticket.split('.')[1]) - now))
  }
  if (!['GET', 'HEAD'].includes(req.method)) return deny()
  const page =
    url.pathname === '/' || url.pathname.endsWith('.html') || req.headers.get('sec-fetch-dest') === 'document'
  const match = (req.headers.get('cookie') || '').match(
    /(?:^|; *)__Host-game=(start|assets)\.([0-9a-f.]+)(?:;|$)/,
  )
  if (!match || !(await verify(match[2], now))) return page ? go(entry) : deny()
  const ticket = match[2],
    fresh = match[1] === 'start' && now - Number(ticket.split('.')[0]) <= 60
  if (page && !fresh) return go(entry)
  const upstream = await ctx.next()
  const html = upstream.headers.get('content-type')?.includes('text/html')
  if (html && !fresh) return go(entry)
  const headers = new Headers(upstream.headers)
  for (const [k, v] of Object.entries(baseHeaders)) headers.set(k, v)
  // Consume the launch on the first HTML response. Reloads always recheck the arcade.
  if (html) headers.append('Set-Cookie', issue('assets.' + ticket, Number(ticket.split('.')[1]) - now))
  return new Response(upstream.body, { headers, status: upstream.status })
}
export const config = { path: '/*', onError: 'fail' }
