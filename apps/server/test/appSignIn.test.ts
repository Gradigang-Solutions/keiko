import { createHash, randomUUID } from 'node:crypto'
import { afterEach, expect, test, vi } from 'vitest'
import { pool } from './syncBackend.ts'
import { testServer, URL as SERVER } from './testServer.ts'

const server = testServer({ google: true })
const challengeFor = (verifier: string) => createHash('sha256').update(verifier).digest('base64url')
const verifier = 'v'.repeat(43)
const apart = { 'x-keiko-app-sign-in': challengeFor(verifier) }

const request = (
  path: string,
  options: { cookie?: string; headers?: Record<string, string>; body?: unknown; method?: string },
) =>
  server.app.fetch(
    new Request(`${SERVER}${path}`, {
      method: options.method ?? 'POST',
      headers: {
        origin: 'http://app.keiko.test',
        ...(options.body ? { 'content-type': 'application/json' } : {}),
        ...(options.cookie ? { cookie: options.cookie } : {}),
        ...options.headers,
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    }),
  )

const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .filter((line) => !/max-age=0/i.test(line))
    .map((line) => line.split(';')[0])
    .join('; ')

const signIn = async (subject: string, cookie = '', headers: Record<string, string> = {}) =>
  cookiesOf(
    await request('/auth/sign-in/social', {
      cookie,
      headers,
      body: { provider: 'google', idToken: { token: subject } },
    }),
  )

const read = async (path: string, cookie: string, headers: Record<string, string> = {}) =>
  (await request(path, { method: 'GET', cookie, headers })).json()

const sessionOf = async (cookie: string, headers: Record<string, string> = {}) =>
  (await read('/auth/get-session', cookie, headers)) as {
    user: { id: string }
    session: { createdAt: string }
  } | null

const userOf = async (cookie: string, headers: Record<string, string> = {}) =>
  (await sessionOf(cookie, headers))?.user.id

const askCode = (cookie: string, headers: Record<string, string> = apart) =>
  request('/app/code', { cookie, headers })

const codeOf = async (response: Response) => ((await response.json()) as { code: string }).code

const redeem = (code: string, given = verifier) =>
  request('/auth/app/redeem', { body: { code, verifier: given } })

afterEach(() => vi.unstubAllGlobals())

test('a browser sign-in gives the app its own session and leaves the browser’s alone', async () => {
  const subject = randomUUID()
  const { userId } = await server.signUp(subject)
  const browser = await signIn(subject)
  const made = await signIn(subject, browser, apart)
  const all = `${browser}; ${made}`
  const signedIn = await sessionOf(all, apart)
  expect(signedIn?.user.id).toBe(userId)
  expect(await userOf(browser, apart)).toBeUndefined()
  expect(await read('/auth/multi-session/list-device-sessions', made)).toEqual([])

  const redeemed = cookiesOf(await redeem(await codeOf(await askCode(all))))

  const own = await sessionOf(redeemed)
  expect(own?.user.id).toBe(userId)
  expect(own?.session.createdAt).toBe(signedIn?.session.createdAt)
  expect(redeemed).toContain('_multi-')
  expect(await userOf(browser)).toBe(userId)
  expect(await userOf(all, apart)).toBeUndefined()
})

test('a code works once, with its verifier, after a sign-in made for it', async () => {
  const subject = randomUUID()
  await server.signUp(subject)
  const browser = await signIn(subject)
  const all = `${browser}; ${await signIn(subject, browser, apart)}`
  const other = { 'x-keiko-app-sign-in': challengeFor('w'.repeat(43)) }
  expect((await askCode(browser)).status).toBe(401)
  expect((await askCode(all, other)).status).toBe(401)

  const code = await codeOf(await askCode(all))

  expect((await redeem(code, 'w'.repeat(43))).status).toBe(401)
  const answers = await Promise.all([redeem(code), redeem(code)])
  expect(answers.map((answer) => answer.status).toSorted()).toEqual([200, 401])
  expect((await redeem(code)).status).toBe(401)
})

test('a provider’s return is kept apart too', async () => {
  const subject = randomUUID()
  const { userId } = await server.signUp(subject)
  const browser = await signIn(subject)
  const started = await request('/auth/sign-in/social', {
    cookie: browser,
    headers: apart,
    body: { provider: 'google', callbackURL: 'http://app.keiko.test/' },
  })
  const { url } = (await started.json()) as { url: string }
  const state = new URL(url).searchParams.get('state')!
  const kept = cookiesOf(started)
  expect(kept).toContain(`keiko-app.state=${state}.${apart['x-keiko-app-sign-in']}`)

  vi.stubGlobal('fetch', async () =>
    Response.json({ access_token: 'access', id_token: subject, token_type: 'Bearer' }),
  )
  const returned = await request(`/auth/callback/google?state=${state}&code=code`, {
    method: 'GET',
    cookie: `${browser}; ${kept}`,
  })

  expect(returned.status).toBe(302)
  const made = cookiesOf(returned)
  const prefix = `keiko-app.${apart['x-keiko-app-sign-in']}.`
  expect(made).toContain('session_token')
  expect(made.split('; ').filter((cookie) => !cookie.startsWith(prefix))).toEqual([])
  expect(await userOf(made, apart)).toBe(userId)
  expect(await userOf(browser)).toBe(userId)
})

test('a malformed challenge is refused and leaves the browser signed in', async () => {
  const subject = randomUUID()
  const { userId } = await server.signUp(subject)
  const browser = await signIn(subject)

  const refused = await request('/auth/sign-in/social', {
    cookie: browser,
    headers: { 'x-keiko-app-sign-in': 'short' },
    body: { provider: 'google', idToken: { token: subject } },
  })

  expect(refused.status).toBe(400)
  expect(refused.headers.getSetCookie()).toEqual([])
  expect(await userOf(browser)).toBe(userId)
})

test('a sign-in older than ten minutes gives no code', async () => {
  const subject = randomUUID()
  const { userId } = await server.signUp(subject)
  const made = await signIn(subject, '', apart)
  await pool.query(
    `UPDATE session SET "createdAt" = "createdAt" - interval '11 minutes' WHERE "userId" = $1`,
    [userId],
  )
  expect(await userOf(made, apart)).toBe(userId)

  expect((await askCode(made)).status).toBe(401)
})
