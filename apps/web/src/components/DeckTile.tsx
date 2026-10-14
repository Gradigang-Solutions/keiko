import type { DeckColor } from '@keiko/core'

/** A deck's initials for its tile: the first letters of its first two words, or its first two. */
export function initials(name: string): string {
  const words = name.split(/[\s·:/_-]+/u).filter(Boolean)
  const letters = words.length > 1 ? words.map((w) => [...w][0]!) : [...(words[0] ?? '')]
  // One character for scripts with no case, where one already says a lot (漢, 한).
  if (letters[0] && !/\p{Lu}|\p{Ll}/u.test(letters[0])) return letters[0]
  return letters
    .slice(0, 2)
    .join('')
    .replace(/^(.)(.)/u, (_, a: string, b: string) => a.toUpperCase() + b.toLowerCase())
}

export function DeckTile({
  deck,
  size = 30,
}: {
  deck: { name: string; color: DeckColor }
  size?: number
}) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-lg font-semibold"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.4),
        background: `var(--deck-${deck.color}-tint)`,
        color: `var(--deck-${deck.color}-ink)`,
      }}
    >
      {initials(deck.name)}
    </span>
  )
}
