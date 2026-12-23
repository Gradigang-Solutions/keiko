import type { ShellInfo } from './shell'

export const APP_SIGN_IN_PATH = '/app-sign-in'
const START_PATH = '/api/app/sign-in'

const CHALLENGE = /^[A-Za-z0-9_-]{43}$/
const CODE = /^[A-Za-z0-9_-]{1,1900}\.[A-Za-z0-9_-]{43}$/
const LONGEST_LINK = 4000
const APPS = ['keiko', 'keiko-rc', 'keiko-dev'] as const satisfies ShellInfo['app'][]

export interface AppSignInRequest {
  challenge: string
  app: ShellInfo['app']
}

export function requestIn(search: string): AppSignInRequest | null {
  const params = new URLSearchParams(search)
  const challenge = params.get('challenge') ?? ''
  const app = APPS.find((name) => name === params.get('app'))
  return app && CHALLENGE.test(challenge) ? { challenge, app } : null
}

const query = ({ challenge, app }: AppSignInRequest) =>
  new URLSearchParams({ challenge, app }).toString()

export const addressOf = (request: AppSignInRequest) => `${APP_SIGN_IN_PATH}?${query(request)}`

export const startOf = (request: AppSignInRequest) => `${START_PATH}?${query(request)}`

const returnTo = (app: ShellInfo['app']) => `${app}://signed-in?`

export const linkTo = ({ app, challenge }: AppSignInRequest, code: string) =>
  `${returnTo(app)}${new URLSearchParams({ code, challenge }).toString()}`

export function codeIn(link: string, { app, challenge }: AppSignInRequest): string | null {
  const start = returnTo(app)
  if (link.length > LONGEST_LINK || !link.startsWith(start)) return null
  const params = new URLSearchParams(link.slice(start.length))
  const code = params.get('code') ?? ''
  return params.get('challenge') === challenge && CODE.test(code) ? code : null
}
