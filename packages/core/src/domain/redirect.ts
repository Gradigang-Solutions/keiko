/** Replaces every string equal to a redirected id (params are plain JSON). */
export function redirectIds(value: unknown, aliases: ReadonlyMap<string, string>): unknown {
  if (aliases.size === 0) return value
  if (typeof value === 'string') return aliases.get(value) ?? value
  if (Array.isArray(value)) return value.map((item) => redirectIds(item, aliases))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redirectIds(v, aliases)]))
  }
  return value
}

/**
 * Ids a command used instead of the ones it was asked to create: a create that found the same
 * thing already there (a deck by name, a topic by path) returns the existing id. Compares each
 * `…Id` the caller chose with the one the command returned.
 */
export function returnedIdRedirects(params: unknown, result: unknown): Map<string, string> {
  const redirects = new Map<string, string>()
  if (!params || typeof params !== 'object' || !result || typeof result !== 'object')
    return redirects
  for (const [key, returned] of Object.entries(result)) {
    const requested = (params as Record<string, unknown>)[key]
    if (key.endsWith('Id') && typeof requested === 'string' && typeof returned === 'string') {
      if (requested !== returned) redirects.set(requested, returned)
    }
  }
  return redirects
}
