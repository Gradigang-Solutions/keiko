/** Its words' letter trigrams, case and punctuation aside: what `similarity` compares. */
export function trigrams(text: string): Set<string> {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  const normal = ` ${words.join(' ')} `
  const grams = new Set<string>()
  for (let i = 0; i + 3 <= normal.length; i++) grams.add(normal.slice(i, i + 3))
  return grams
}

/** How alike two texts are, 0 to 1 (Jaccard over trigrams). */
export function similarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let shared = 0
  for (const gram of a) if (b.has(gram)) shared++
  return shared / (a.size + b.size - shared)
}

/** Levenshtein distance: how far a name is from a misspelling of it. */
export function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    row = next
  }
  return row[b.length]!
}
