import type { DeckColor } from '@keiko/core'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { cn } from 'cn'
import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Kbd } from '@keiko/ui-web/components/kbd'
import type { ReactNode } from 'react'
import { usePhone } from '@/lib/phone'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'

interface DeckNode {
  id: string
  path: string
  color: DeckColor
  children: DeckNode[]
}

/** A deck tree as a list, parents before their subdecks. */
export const flatDecks = <D extends { children: readonly D[] }>(nodes: readonly D[]): D[] =>
  nodes.flatMap((deck) => [deck, ...flatDecks(deck.children)])

/** Every live deck, parents before their subdecks, with its full path. */
export function useDeckOptions(): { id: string; path: string; color: DeckColor }[] | undefined {
  const decks = useQuery('deck.list', undefined)
  if (!decks) return undefined
  return flatDecks<DeckNode>(decks).map(({ id, path, color }) => ({ id, path, color }))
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

/**
 * A create modal's frame (10 §1, §5): on a desktop, a dialog 56 px from the top with its title,
 * description and Esc; on a phone, full screen (`full`) or a bottom sheet, with Cancel, the title
 * and the primary action (submitting the form named `form`) across the top.
 */
export function ModalFrame({
  title,
  description,
  width,
  phoneLayout,
  form,
  action,
  canSubmit,
  onCancel,
  children,
}: {
  title: string
  description: string
  /** Desktop width, as a Tailwind class (`sm:max-w-[720px]`). */
  width: string
  phoneLayout: 'full' | 'sheet'
  form: string
  action: string
  canSubmit: boolean
  onCancel: () => void
  children: ReactNode
}) {
  const t = useT()
  const phone = usePhone()
  if (phone) {
    return (
      <DialogContent
        showCloseButton={false}
        className={cn(
          // A column: the form takes the height under the header (the dialog's grid would share it).
          'flex max-w-none flex-col gap-0 rounded-none p-0',
          phoneLayout === 'full'
            ? 'inset-0 h-dvh w-full translate-x-0 translate-y-0'
            : 'inset-x-0 top-auto bottom-0 max-h-[90dvh] w-full translate-x-0 translate-y-0 rounded-t-2xl',
        )}
      >
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line-soft px-4">
          <button type="button" className="text-[15px] text-brand-text" onClick={onCancel}>
            {t('dialog.cancel')}
          </button>
          <DialogTitle className="flex-1 text-center text-[15px] font-semibold">
            {title}
          </DialogTitle>
          <button
            type="submit"
            form={form}
            disabled={!canSubmit}
            className="text-[15px] font-semibold text-brand-text disabled:text-ink-4"
          >
            {action}
          </button>
        </div>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">{children}</div>
      </DialogContent>
    )
  }
  return (
    <DialogContent
      className={cn(
        'top-14 max-h-[calc(100vh-7rem)] translate-y-0 gap-[18px] overflow-y-auto rounded-2xl',
        width,
      )}
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          {title}
          <Kbd className="ms-auto me-8">Esc</Kbd>
        </DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {children}
    </DialogContent>
  )
}
