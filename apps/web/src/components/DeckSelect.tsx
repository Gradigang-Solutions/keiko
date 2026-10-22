import type { DeckColor } from '@keiko/core'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { flatDecks, type DeckNode } from '@/lib/decks'

/** Read only while `wanted`: the deck list recounts due cards after each change. */
export function useDeckOptions(
  wanted = true,
): { id: string; path: string; color: DeckColor }[] | undefined {
  const decks = useQuery('deck.list', wanted ? undefined : null)
  if (!decks) return undefined
  return flatDecks<DeckNode>(decks).map(({ id, path, color }) => ({ id, path, color }))
}

/** Radix's select values can't be empty. */
export const NONE = '__none__'

export function DeckSelect({
  id,
  value,
  onChange,
  placeholder,
  none,
  exclude,
  className,
}: {
  id?: string | undefined
  value: string | null
  onChange: (deckId: string | null) => void
  placeholder?: string | undefined
  none?: string | undefined
  exclude?: ReadonlySet<string> | undefined
  className?: string | undefined
}) {
  const t = useT()
  const decks = useDeckOptions()
  return (
    <Select
      value={value ?? (none ? NONE : '')}
      onValueChange={(next) => onChange(next === NONE ? null : next)}
    >
      <SelectTrigger id={id} className={cn('w-full', className)}>
        <SelectValue placeholder={placeholder ?? t('deck.choose')} />
      </SelectTrigger>
      <SelectContent>
        {none && <SelectItem value={NONE}>{none}</SelectItem>}
        {(decks ?? [])
          .filter((deck) => !exclude?.has(deck.id))
          .map((deck) => (
            <SelectItem key={deck.id} value={deck.id}>
              <span
                className="size-2.5 shrink-0 rounded-swatch"
                style={{ background: `var(--deck-${deck.color}-dot)` }}
              />
              <span dir="auto">{deck.path}</span>
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  )
}
