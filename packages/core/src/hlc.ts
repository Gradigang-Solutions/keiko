// String form `<ms, 15 digits>:<counter, 5 digits>:<node>` sorts in clock order.
export interface Hlc {
  readonly ms: number
  readonly counter: number
  readonly node: string
}

const MS_DIGITS = 15
const COUNTER_DIGITS = 5
const MAX_COUNTER = 10 ** COUNTER_DIGITS - 1

export class HlcError extends Error {
  override name = 'HlcError'
}

export function hlcTick(last: Hlc, physicalMs: number): Hlc {
  if (physicalMs > last.ms) return { ms: physicalMs, counter: 0, node: last.node }
  return bump(last.ms, last.counter + 1, last.node)
}

export const MAX_CLOCK_AHEAD_MS = 24 * 60 * 60 * 1000

export function hlcReceive(
  last: Hlc,
  remote: Hlc,
  physicalMs: number,
  maxDriftMs = MAX_CLOCK_AHEAD_MS,
): Hlc {
  // A remote clock too far ahead isn't followed: local timestamps would run ahead with it.
  if (remote.ms - physicalMs > maxDriftMs) return hlcTick(last, physicalMs)
  const ms = Math.max(last.ms, remote.ms, physicalMs)
  if (ms === last.ms && ms === remote.ms) {
    return bump(ms, Math.max(last.counter, remote.counter) + 1, last.node)
  }
  if (ms === last.ms) return bump(ms, last.counter + 1, last.node)
  if (ms === remote.ms) return bump(ms, remote.counter + 1, last.node)
  return { ms, counter: 0, node: last.node }
}

function bump(ms: number, counter: number, node: string): Hlc {
  if (counter > MAX_COUNTER) return { ms: ms + 1, counter: 0, node }
  return { ms, counter, node }
}

export function formatHlc(hlc: Hlc): string {
  return `${String(hlc.ms).padStart(MS_DIGITS, '0')}:${String(hlc.counter).padStart(COUNTER_DIGITS, '0')}:${hlc.node}`
}

export function parseHlc(value: string): Hlc {
  const first = value.indexOf(':')
  const second = value.indexOf(':', first + 1)
  const ms = Number(value.slice(0, first))
  const counter = Number(value.slice(first + 1, second))
  const node = value.slice(second + 1)
  if (
    first !== MS_DIGITS ||
    second !== MS_DIGITS + COUNTER_DIGITS + 1 ||
    !node ||
    !/^\d+$/.test(value.slice(0, second).replace(':', ''))
  ) {
    throw new HlcError(`Invalid HLC timestamp: ${value}`)
  }
  return { ms, counter, node }
}

export function compareHlc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export interface HlcClock {
  tick(): string
  receive(remote: string): void
  last(): string
}

export interface HlcClockOptions {
  node: string
  now?: () => number
  last?: string
  maxDriftMs?: number
}

export function createHlcClock(options: HlcClockOptions): HlcClock {
  const now = options.now ?? (() => Date.now())
  let state: Hlc = options.last
    ? { ...parseHlc(options.last), node: options.node }
    : { ms: 0, counter: 0, node: options.node }
  return {
    tick() {
      state = hlcTick(state, now())
      return formatHlc(state)
    },
    receive(remote) {
      state = hlcReceive(state, parseHlc(remote), now(), options.maxDriftMs)
    },
    last: () => formatHlc(state),
  }
}
