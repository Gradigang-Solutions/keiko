import { SelectItem } from '@keiko/ui-web/components/select'
import { useT } from '@/shared/hooks/i18n/useT'
import { ColorDot } from '@/shared/ui/controls/ColorDot'
import { NullableSelect } from '@/shared/ui/forms/NullableSelect'
import { useDeckOptions } from '../hooks/useDeckOptions'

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
