/**
 * Hybrid logical clock. Every command run gets one HLC timestamp; it orders events across devices
 * and preserves the original time of work done offline (a review done last Tuesday keeps last
 * Tuesday's time). Pure functions over `Hlc` values, plus a small stateful clock for a device.
 *
 * String form: `<ms, 15 digits>:<counter, 5 digits>:<node>`, which sorts lexicographically in
 * clock order.
 */
export interface Hlc {
  /** Physical component, milliseconds since the epoch. */
  readonly ms: number
  /** Logical component, disambiguates timestamps within the same millisecond. */
  readonly counter: number
  /** Device id. Breaks ties between devices. */
  readonly node: string
}

const MS_DIGITS = 15
const COUNTER_DIGITS = 5
const MAX_COUNTER = 10 ** COUNTER_DIGITS - 1

export class HlcError extends Error {
  override name = 'HlcError'
}

/** Next timestamp for a local event. */
export function hlcTick(last: Hlc, physicalMs: number): Hlc {
  if (physicalMs > last.ms) return { ms: physicalMs, counter: 0, node: last.node }
  return bump(last.ms, last.counter + 1, last.node)
}

/**
 * How far ahead of a server's clock a device's time may be (device clocks drift): servers refuse
 * rows and chats dated further ahead, and a device doesn't follow a remote clock further ahead
 * of its own.
 */
export const MAX_CLOCK_AHEAD_MS = 24 * 60 * 60 * 1000

/** Next local timestamp after observing a remote one, so later local events sort after it. */
export function hlcReceive(
  last: Hlc,
  remote: Hlc,
  physicalMs: number,
  maxDriftMs = MAX_CLOCK_AHEAD_MS,
): Hlc {
  // A remote clock too far ahead isn't followed: local timestamps would run ahead with it.
  // Servers refuse such events, so this only happens when this device's clock is far behind.
  if (remote.ms - physicalMs > maxDriftMs) return hlcTick(last, physicalMs)
  const ms = Math.max(last.ms, remote.ms, physicalMs)
  if (ms === last.ms && ms === remote.ms) {
    return bump(ms, Math.max(last.counter, remote.counter) + 1, last.node)
  }
  if (ms === last.ms) return bump(ms, last.counter + 1, last.node)
  if (ms === remote.ms) return bump(ms, remote.counter + 1, last.node)
  return { ms, counter: 0, node: last.node }
}

/** Past the counter's range, the timestamp moves to the next millisecond: still later, still unique. */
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
  /** Timestamp for a new local command run. */
  tick(): string
  /** Merge a timestamp seen in a remote event. */
  receive(remote: string): void
  /** Last timestamp issued or observed. */
  last(): string
}

export interface HlcClockOptions {
  node: string
  /** Wall-clock milliseconds. */
  now?: () => number
  /** Last timestamp persisted on this device, so the clock never goes backwards across restarts. */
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
