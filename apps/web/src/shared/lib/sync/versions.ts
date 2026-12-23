import type { Release } from '@keiko/data'

export const APP_VERSION = import.meta.env.KEIKO_VERSION

export const APP_RELEASE: Release = {
  version: APP_VERSION,
  compatibility: import.meta.env.KEIKO_COMPATIBILITY,
}

export const SERVER_BEHIND = 'serverBehind'
export const APP_BEHIND = 'appBehind'
