export const APP_VERSION = import.meta.env.KEIKO_VERSION

export const SERVER_BEHIND = 'serverBehind'
export const APP_BEHIND = 'appBehind'

const partsOf = (version: string) => {
  const dash = version.indexOf('-')
  const main = (dash === -1 ? version : version.slice(0, dash)).split('.').map(Number)
  const pre = dash === -1 ? [] : version.slice(dash + 1).split('.')
  return { main, pre }
}

const compareIds = (a: string, b: string) => {
  const numeric = /^\d+$/
  if (numeric.test(a) && numeric.test(b)) return Number(a) - Number(b)
  if (numeric.test(a)) return -1
  if (numeric.test(b)) return 1
  return a < b ? -1 : a > b ? 1 : 0
}

export function compareVersions(a: string, b: string): number {
  const left = partsOf(a)
  const right = partsOf(b)
  for (let i = 0; i < 3; i++) {
    const step = (left.main[i] ?? 0) - (right.main[i] ?? 0)
    if (step !== 0) return Math.sign(step)
  }
  if (left.pre.length === 0 || right.pre.length === 0) {
    return Math.sign(right.pre.length - left.pre.length)
  }
  for (let i = 0; i < Math.max(left.pre.length, right.pre.length); i++) {
    if (left.pre[i] === undefined) return -1
    if (right.pre[i] === undefined) return 1
    const step = compareIds(left.pre[i]!, right.pre[i]!)
    if (step !== 0) return Math.sign(step)
  }
  return 0
}
