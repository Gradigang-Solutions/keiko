import { deckColors, TOPIC_SEPARATOR, type DeckColor } from '@keiko/core'
import { cn } from 'cn'
import { useFormat } from '@/lib/format'

/** A topic's colour: its root tag's, picked from the deck colours by the root's name. */
export function topicColor(path: string): DeckColor {
  const root = path.split(TOPIC_SEPARATOR)[0] ?? path
  // FNV-1a: close names still land on different colours. Grey is left out.
  let hash = 2166136261
  for (const char of root) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619) >>> 0
  return deckColors[hash % (deckColors.length - 1)]!
}

/** The square of a topic's colour, before its path. */
export function TopicDot({ path, className }: { path: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('size-2 shrink-0 rounded-[2px]', className)}
      style={{ background: `var(--deck-${topicColor(path)}-ink)` }}
    />
  )
}

/** How mastery shows: green from 70, grey from 50, amber below. */
export function masteryTone(mastery: number) {
  return mastery >= 70
    ? { text: 'text-green', bar: 'bg-green' }
    : mastery >= 50
      ? { text: 'text-ink-3', bar: 'bg-ink-3' }
      : { text: 'text-amber', bar: 'bg-amber' }
}

/** Mastery as a bar and its percentage. */
export function MasteryBar({
  mastery,
  className,
  barClassName,
}: {
  mastery: number
  className?: string
  barClassName?: string
}) {
  const format = useFormat()
  const tone = masteryTone(mastery)
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <span className={cn('h-1 flex-1 overflow-hidden rounded-sm bg-line-soft', barClassName)}>
        <span className={cn('block h-full', tone.bar)} style={{ width: `${mastery}%` }} />
      </span>
      <span className={cn('font-mono text-[11.5px]', tone.text)}>
        {format.percent(mastery / 100)}
      </span>
    </span>
  )
}

/** A topic path's last segment (its name in the tree). */
export const leafName = (path: string) => path.split(TOPIC_SEPARATOR).at(-1) ?? path
