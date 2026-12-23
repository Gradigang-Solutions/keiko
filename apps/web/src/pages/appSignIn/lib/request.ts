export const APP_SIGN_IN_PATH = '/app-sign-in'

const CHALLENGE = /^[A-Za-z0-9_-]{43}$/
const APPS = ['keiko', 'keiko-rc'] as const

export interface AppSignInRequest {
  challenge: string
  app: (typeof APPS)[number]
}

export function requestIn(search: string): AppSignInRequest | null {
  const params = new URLSearchParams(search)
  const challenge = params.get('challenge') ?? ''
  const app = APPS.find((name) => name === params.get('app'))
  return app && CHALLENGE.test(challenge) ? { challenge, app } : null
}

export const addressOf = ({ challenge, app }: AppSignInRequest) =>
  `${APP_SIGN_IN_PATH}?${new URLSearchParams({ challenge, app }).toString()}`

export const linkTo = ({ app }: AppSignInRequest, code: string) =>
  `${app}://signed-in?code=${encodeURIComponent(code)}`
