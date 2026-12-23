import compare from 'semver/functions/compare.js'
import satisfies from 'semver/functions/satisfies.js'
import validRange from 'semver/ranges/valid.js'

export interface Release {
  version: string
  compatibility: { server: string; app: string }
}

export interface ServerRelease {
  version: string | null
  app: string | null
}

export type Compatibility = 'compatible' | 'serverTooOld' | 'appTooOld'

const CANDIDATES_TOO = { includePrerelease: true }

export const isRange = (range: string) => validRange(range) !== null

export function readRelease({ version, compatibility }: Release): Release {
  const resolve = (range: string) => range.replace(/(?<![\w.-])next(?![\w.-])/g, version)
  return {
    version,
    compatibility: { server: resolve(compatibility.server), app: resolve(compatibility.app) },
  }
}

export function serverRelease(headers: { get(name: string): string | null }): ServerRelease {
  return { version: headers.get('Keiko-Version'), app: headers.get('Keiko-Compatible-App') }
}

export function compatibility(server: ServerRelease, app: Release): Compatibility {
  if (
    server.version === null ||
    !satisfies(server.version, app.compatibility.server, CANDIDATES_TOO)
  ) {
    return 'serverTooOld'
  }
  if (
    server.app !== null &&
    isRange(server.app) &&
    !satisfies(app.version, server.app, CANDIDATES_TOO)
  ) {
    return 'appTooOld'
  }
  return 'compatible'
}

export function compareVersions(a: string, b: string): number {
  return compare(a, b)
}
