import type { MiddlewareHandler } from 'hono'
import { setCookie } from 'hono/cookie'

export const APART_SECONDS = 10 * 60

const HEADER = 'x-keiko-app-sign-in'
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/
const PREFIX = 'keiko-app.'
const STATE_COOKIE = `${PREFIX}state`

interface Cookie {
  name: string
  value: string
}

const prefixOf = (challenge: string) => `${PREFIX}${challenge}.`

export const isSessionCookie = (name: string) =>
  /session_(token|data)$/.test(name) || name.includes('_multi-')

export function challengeOf(request: Request): string | null {
  const challenge = request.headers.get(HEADER)
  return challenge && CHALLENGE.test(challenge) ? challenge : null
}

function parsePair(pair: string): Cookie | null {
  const equals = pair.indexOf('=')
  if (equals === -1) return null
  return { name: pair.slice(0, equals).trim(), value: pair.slice(equals + 1).trim() }
}

const cookiesOf = (request: Request) =>
  (request.headers.get('cookie') ?? '').split(';').flatMap((pair) => parsePair(pair) ?? [])

function returningChallenge(url: URL, cookies: readonly Cookie[]): string | null {
  const state = url.searchParams.get('state')
  if (!state || !url.pathname.startsWith('/auth/callback/')) return null
  const kept = cookies.find(
    ({ name, value }) => name === STATE_COOKIE && value.startsWith(`${state}.`),
  )
  const challenge = kept?.value.slice(state.length + 1) ?? ''
  return CHALLENGE.test(challenge) ? challenge : null
}

function seenApart(cookies: readonly Cookie[], challenge: string): Cookie[] {
  const prefix = prefixOf(challenge)
  return cookies.flatMap(({ name, value }) => {
    if (!name.startsWith(PREFIX)) return isSessionCookie(name) ? [] : [{ name, value }]
    const original = name.slice(prefix.length)
    return name.startsWith(prefix) && isSessionCookie(original) ? [{ name: original, value }] : []
  })
}

function withCookies(request: Request, cookies: readonly Cookie[]): Request {
  const headers = new Headers(request.headers)
  if (cookies.length === 0) headers.delete('cookie')
  else headers.set('cookie', cookies.map(({ name, value }) => `${name}=${value}`).join('; '))
  return new Request(request, { headers })
}

function keptApart(line: string, challenge: string): string {
  const [pair = '', ...attributes] = line.split(';').map((part) => part.trim())
  if (!isSessionCookie(pair.split('=')[0] ?? '')) return line
  const renamed = `${prefixOf(challenge)}${pair}`
  if (attributes.some((attribute) => /^max-age=0$/i.test(attribute))) {
    return [renamed, ...attributes].join('; ')
  }
  const others = attributes.filter((attribute) => !/^(max-age|expires)=/i.test(attribute))
  return [renamed, `Max-Age=${APART_SECONDS}`, ...others].join('; ')
}

async function startedState(response: Response): Promise<string | null> {
  if (!response.ok) return null
  const { url } = (await response.clone().json()) as { url?: unknown }
  return typeof url === 'string' ? new URL(url).searchParams.get('state') : null
}

export function apart(): MiddlewareHandler {
  return async (c, next) => {
    const asked = challengeOf(c.req.raw)
    if (!asked && c.req.raw.headers.has(HEADER)) return c.json({ error: 'Invalid challenge' }, 400)
    const cookies = cookiesOf(c.req.raw)
    const challenge = asked ?? returningChallenge(new URL(c.req.url), cookies)
    if (!challenge) {
      const ordinary = cookies.filter(({ name }) => !name.startsWith(PREFIX))
      if (ordinary.length < cookies.length) c.req.raw = withCookies(c.req.raw, ordinary)
      return next()
    }
    c.req.raw = withCookies(c.req.raw, seenApart(cookies, challenge))
    c.req.raw.headers.delete('authorization')
    await next()
    const lines = c.res.headers.getSetCookie()
    if (lines.length === 0) return
    c.res.headers.delete('set-cookie')
    for (const line of lines) c.res.headers.append('set-cookie', keptApart(line, challenge))
    if (c.req.path !== '/auth/sign-in/social') return
    const state = await startedState(c.res)
    if (!state) return
    setCookie(c, STATE_COOKIE, `${state}.${challenge}`, {
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
      secure: lines.some((line) => /;\s*secure/i.test(line)),
      maxAge: APART_SECONDS,
    })
  }
}
