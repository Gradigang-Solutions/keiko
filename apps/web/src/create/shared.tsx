import type { DeckColor } from '@keiko/core'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { cn } from 'cn'
import type { ReactNode } from 'react'
import { useT } from '../language'
import { useQuery } from '../read'

interface DeckNode {
  id: string
  path: string
  color: DeckColor
  children: DeckNode[]
}

/** Every live deck, parents before their subdecks, with its full path. */
export function useDeckOptions(): { id: string; path: string; color: DeckColor }[] | undefined {
  const decks = useQuery('deck.list', undefined)
  if (!decks) return undefined
  const flat = (nodes: readonly DeckNode[]): DeckNode[] =>
    nodes.flatMap((deck) => [deck, ...flat(deck.children)])
  return flat(decks).map(({ id, path, color }) => ({ id, path, color }))
}

/** A note type's name: built-in ones in the interface's language. */
export function useNoteTypeName(): (type: {
  id: string
  name: string
  builtIn: boolean
}) => string {
  const t = useT()
  return (type) =>
    type.builtIn && (type.id === 'basic' || type.id === 'basicReverse' || type.id === 'cloze')
      ? t(`noteType.${type.id}`)
      : type.name
}

/** A form label in small caps, as the create modals show them. */
export function FieldLabel({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) {
  return (
    <label
      htmlFor={htmlFor}
      className="text-[11.5px] font-medium tracking-[0.04em] text-ink-4 uppercase"
    >
      {children}
    </label>
  )
}

/** The value of a "none" choice in a select (Radix's can't be empty). */
export const NONE = '__none__'

/** A deck picker: decks by path, each with its colour. */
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
  /** A "no deck" choice (a top-level deck has no parent), with this label. */
  none?: string | undefined
  /** Decks that can't be chosen (a deck can't move into itself). */
  exclude?: ReadonlySet<string> | undefined
  className?: string | undefined
}) {
  const t = useT()
  const decks = useDeckOptions()
  return (
    <Select
      // Nothing chosen and no "none" choice: the placeholder shows.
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
                className="size-2 shrink-0 rounded-[2px]"
                style={{ background: `var(--deck-${deck.color}-ink)` }}
              />
              <span dir="auto">{deck.path}</span>
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  )
}
