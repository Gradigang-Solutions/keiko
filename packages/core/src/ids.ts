/**
 * Id generation. Commands never generate ids themselves: they call `ctx.ids.next()`, which
 * the bus backs with one of these generators. Ids handed out during a command run are recorded
 * so the command can be replayed during sync rebase with the same ids.
 */
export interface IdGenerator {
  next(): string
}

export interface UuidV7Options {
  /** Wall-clock milliseconds. */
  now?: () => number
  /** Fills the array with random bytes. */
  random?: (bytes: Uint8Array) => Uint8Array
}

/** Time-ordered UUIDv7 ids (RFC 9562). The default for real devices. */
export function createUuidV7Ids(options: UuidV7Options = {}): IdGenerator {
  const now = options.now ?? (() => Date.now())
  const random = options.random ?? defaultRandom
  return {
    next() {
      const bytes = random(new Uint8Array(16))
      let ms = now()
      for (let i = 5; i >= 0; i--) {
        bytes[i] = ms % 256
        ms = Math.floor(ms / 256)
      }
      bytes[6] = (bytes[6]! & 0x0f) | 0x70
      bytes[8] = (bytes[8]! & 0x3f) | 0x80
      let hex = ''
      for (const byte of bytes) hex += byte.toString(16).padStart(2, '0')
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
    },
  }
}

/** Web Crypto exists in browsers, Node and (polyfilled) React Native; core has no DOM types. */
function defaultRandom(bytes: Uint8Array): Uint8Array {
  const { crypto } = globalThis as { crypto?: { getRandomValues(array: Uint8Array): Uint8Array } }
  if (!crypto) throw new Error('No crypto.getRandomValues: pass `random` to createUuidV7Ids')
  return crypto.getRandomValues(bytes)
}

/** Predictable ids (`id-000001`, `id-000002`, …) for tests. They sort in creation order. */
export function createSequentialIds(prefix = 'id'): IdGenerator {
  let n = 0
  return {
    next: () => `${prefix}-${String(++n).padStart(6, '0')}`,
  }
}

/**
 * The ids of one command run, each asked for by a key that says what it's for (`note`,
 * `card:1`, `topic:lang::verbs`). A replay hands back the recorded id for each key, so a run
 * that branches differently (a topic now exists) can't shift ids onto other things; keys the
 * original run never used get fresh ids. Keys are unique within a run.
 */
export interface KeyedIds {
  next(key: string): string
  /** The same ids, with every key prefixed (for a nested command run). */
  scope(prefix: string): KeyedIds
}

/** A run asked for the same id key twice: a bug in the command, reported as a refusal. */
export class IdKeyError extends Error {
  override name = 'IdKeyError'
}

export function createKeyedIds(
  source: IdGenerator,
  recorded: Readonly<Record<string, string>> = {},
): KeyedIds & { readonly issued: Readonly<Record<string, string>> } {
  const issued: Record<string, string> = {}
  const take = (key: string) => {
    if (Object.hasOwn(issued, key)) throw new IdKeyError(`Id key "${key}" used twice in one run`)
    const id = Object.hasOwn(recorded, key) ? recorded[key]! : source.next()
    issued[key] = id
    return id
  }
  const scoped = (prefix: string): KeyedIds => ({
    next: (key) => take(prefix + key),
    scope: (inner) => scoped(`${prefix}${inner}/`),
  })
  return { ...scoped(''), issued }
}
