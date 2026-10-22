import type { DeckColor } from '@keiko/core'
import { SelectItem } from '@keiko/ui-web/components/select'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { flatDecks, type DeckNode } from '@/lib/decks'
import { ColorDot } from './controls/ColorDot'
import { NullableSelect } from './forms/select/NullableSelect'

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
    <NullableSelect
      value={value}
      onChange={onChange}
      none={none}
      placeholder={placeholder ?? t('deck.choose')}
      {...(id === undefined ? {} : { id })}
      {...(className === undefined ? {} : { className })}
    >
      {(decks ?? [])
        .filter((deck) => !exclude?.has(deck.id))
        .map((deck) => (
          <SelectItem key={deck.id} value={deck.id}>
            <ColorDot color={`var(--deck-${deck.color}-dot)`} shape="square" />
            <span dir="auto">{deck.path}</span>
          </SelectItem>
        ))}
    </NullableSelect>
  )
}
