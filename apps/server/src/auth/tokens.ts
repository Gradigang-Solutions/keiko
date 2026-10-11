import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Short-lived tokens the server signs and later checks (a passkey registration's `context`), so a
 * client can carry what the server decided without being able to change it.
 */
export function createTokens(secret: string, now: () => number = Date.now) {
  const sign = (body: string) => createHmac('sha256', secret).update(body).digest('base64url')
  return {
    issue(payload: Record<string, unknown>, ttlMs: number): string {
      const body = Buffer.from(JSON.stringify({ ...payload, exp: now() + ttlMs })).toString(
        'base64url',
      )
      return `${body}.${sign(body)}`
    },
    /** The payload, or null when the token is forged, malformed or expired. */
    check(token: string): Record<string, unknown> | null {
      const [body, signature] = token.split('.')
      if (!body || !signature) return null
      const expected = Buffer.from(sign(body))
      const given = Buffer.from(signature)
      if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
      try {
        const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as Record<
          string,
          unknown
        >
        return typeof payload['exp'] === 'number' && payload['exp'] > now() ? payload : null
      } catch {
        return null
      }
    },
  }
}

export type Tokens = ReturnType<typeof createTokens>
