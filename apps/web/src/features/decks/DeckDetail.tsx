import { type DeckColor, deckColors, sameJson } from '@keiko/core'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@keiko/ui-web/components/alert-dialog'
import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Input } from '@keiko/ui-web/components/input'
import { Progress } from '@keiko/ui-web/components/progress'
import { RadioGroup, RadioGroupItem } from '@keiko/ui-web/components/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { cn } from 'cn'
import { ChevronRight, MoreHorizontal, Play } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useMinute, useQuery, useQueryOrNull } from '@/lib/read'
import { useStartReview } from '@/features/review'
import { type Own, type StudyKey, StudySettings } from './StudySettings'
import { DeckSelect, NONE } from '@/components/DeckSelect'
import { deckTerm } from '@/lib/cards'
import { DeckTile } from '@/components/DeckTile'
import { PhoneBar } from '@/components/PhoneBar'
import { Swatch } from '@/components/Swatch'
import { useLongChanges } from '@/components/LongChange'
import { PresetDialog } from './PresetDialog'

function Section({
  title,
  children,
  end,
}: {
  title: string
  children: ReactNode
  end?: ReactNode
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h2 className="text-[11.5px] font-medium tracking-[0.04em] text-ink-4 uppercase">
          {title}
        </h2>
        {end && <div className="ms-auto">{end}</div>}
      </div>
      {children}
    </section>
  )
}

/**
 * A deck (05 §4): what's due, studying it, its top topics, its preset and its study settings.
 * On a desktop, the permanent panel beside the list; on a phone (M07), a screen of its own.
 */
export function DeckDetail({ deckId, phone }: { deckId: string; phone: boolean }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const long = useLongChanges()
  const minute = useMinute()
  const startReview = useStartReview()
  const deck = useQueryOrNull('deck.get', { deckId })
  // Study settings as a form: edits stay here until Save sends them together (another deck: none).
  const [draft, setDraft] = useState<Own>({})
  useEffect(() => setDraft({}), [deckId])
  const today = useQuery('review.queue.get', { scope: { deckId } }, [minute])
  const tree = useQuery('deck.list', undefined)
  const topics = useQuery('topic.list', { sort: 'name' })
  const fail = (error: unknown) => reportFailure(t, error)
  if (deck === null) {
    return (
      <div className="rounded-xl border border-dashed border-line px-5 py-8 text-center text-[13.5px] text-ink-4">
        {t('screen.notFound')}
      </div>
    )
  }
  if (!deck) return null
  const subdecks = (tree && findDeck(tree, deckId)?.children.length) ?? 0
  const mastery = new Map((topics ?? []).map((topic) => [topic.path, topic]))
  /** The edits that differ from the deck's own settings: what Save sends. */
  const edits = Object.fromEntries(
    Object.entries(draft).filter(
      ([key, value]) => !sameJson(value ?? null, (deck.settings as Own)[key as StudyKey] ?? null),
    ),
  )
  const edited = Object.keys(edits).length > 0
  // What the form shows: the values in effect, the edits over them (one made inherited again
  // shows what it was until saved).
  const shown = {
    ...deck.effective,
    ...Object.fromEntries(Object.entries(draft).filter(([, value]) => value != null)),
  } as typeof deck.effective
  const save = () =>
    void long
      .run('deck.settings.update', { deckId, ...edits })
      .then((saved) => {
        // A recalculation declined: the edits stay, to save or cancel.
        if (saved) setDraft({})
      })
      .catch(fail)

  const header = (
    <div
      className={cn(
        'flex gap-3',
        phone ? 'relative flex-col items-center text-center' : 'items-center',
      )}
    >
      <DeckTile deck={deck} size={phone ? 56 : 40} />
      <div className="flex min-w-0 flex-1 flex-col">
        <h1
          dir="auto"
          className={cn('font-semibold', phone ? 'text-[22px]' : 'truncate text-[17px]')}
        >
          {deck.name}
        </h1>
        <p className="text-[12.5px] text-ink-4">
          {t('decks.meta', {
            created: format.date(deck.createdAt, { month: 'long', year: 'numeric' }),
            subdecks: subdecks,
          })}
        </p>
      </div>
      {phone ? (
        <div className="absolute end-0 top-0">
          <DeckMenu deck={deck} />
        </div>
      ) : (
        <DeckMenu deck={deck} />
      )}
    </div>
  )

  return (
    <div
      className={cn(
        'flex flex-col gap-5',
        phone ? 'px-4 pt-3 pb-4' : 'rounded-xl border border-line bg-surface px-5 py-5',
      )}
    >
      {phone && (
        <PhoneBar
          back={{
            label: t('screen.decks'),
            onBack: () => void bus.execute('nav.decks.open').catch(console.error),
          }}
        />
      )}
      {header}
      <div className="grid grid-cols-4 overflow-hidden rounded-lg border border-line-soft">
        {[
          [today?.review, t('decks.due'), 'text-ink-1'],
          [today?.learning, t('decks.learning'), 'text-amber'],
          [today?.new, t('decks.new'), 'text-brand-text'],
          [deck.total, t('decks.total'), 'text-ink-1'],
        ].map(([value, label, tone], i) => (
          <div
            key={i}
            className="flex flex-col items-center gap-0.5 border-line-soft py-2.5 not-first:border-s"
          >
            <span className={cn('font-mono text-[17px] font-medium', tone as string)}>
              {value === undefined ? '–' : format.number(value as number)}
            </span>
            <span className="text-[11.5px] text-ink-4">{label as string}</span>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <Button
          className="flex-1"
          onClick={() => void startReview({ scope: { kind: 'deck', deckId } })}
        >
          <Play className="size-4 fill-current" />
          {t('decks.study')}
        </Button>
        <Button
          variant="outline"
          className="flex-1"
          onClick={() =>
            void bus.execute('nav.browse.open', { query: deckTerm(deck.path) }).catch(fail)
          }
        >
          {t(phone ? 'decks.cards' : 'decks.browse')}
        </Button>
      </div>
      {deck.topTopics.length > 0 && (
        <Section
          title={t('decks.topics')}
          end={
            <button
              type="button"
              className="text-[12.5px] text-brand-text hover:underline"
              onClick={() =>
                void bus.execute('nav.topics.open', { deckId: deck.id }).catch(console.error)
              }
            >
              {t('decks.allTopics', { count: deck.topics })}
            </button>
          }
        >
          {deck.topTopics.map((topic) => {
            const known = mastery.get(topic.path)
            return (
              <button
                key={topic.path}
                type="button"
                disabled={!known}
                className="flex items-center gap-3 rounded-md px-1 py-1 text-start hover:bg-pane"
                onClick={() =>
                  known &&
                  void bus.execute('nav.topic.open', { topicId: known.id }).catch(console.error)
                }
              >
                <span dir="auto" className="min-w-0 flex-1 truncate font-mono text-[12.5px]">
                  {topic.path}
                </span>
                <span className="text-[12px] text-ink-4">
                  {t('home.cards', { count: topic.cards })}
                </span>
                {known && (
                  <span className="w-16">
                    <span className="block h-1 overflow-hidden rounded-sm bg-line-soft">
                      <span
                        className="block h-full bg-green"
                        style={{ width: `${known.mastery}%` }}
                      />
                    </span>
                  </span>
                )}
                {phone && <ChevronRight className="size-4 text-ink-4 rtl:-scale-x-100" />}
              </button>
            )
          })}
        </Section>
      )}
      {deck.noteTypes.length > 0 && (
        <Section title={t('decks.noteTypes')}>
          {deck.noteTypes.map((type) => (
            <button
              key={type.id}
              type="button"
              // Built-in types have no page: they can't change.
              disabled={type.builtIn}
              className="flex items-center gap-3 rounded-md px-1 py-1 text-start hover:bg-pane disabled:hover:bg-transparent"
              onClick={() =>
                void bus.execute('nav.noteType.open', { noteTypeId: type.id }).catch(fail)
              }
            >
              <span dir="auto" className="min-w-0 flex-1 truncate text-[13px]">
                {type.name}
              </span>
              {type.builtIn && (
                <span className="text-[12px] text-ink-4">{t('noteTypes.builtInGroup')}</span>
              )}
              <span className="text-[12px] text-ink-4">
                {t('settings.notesCount', { count: type.notes })}
              </span>
              {phone && !type.builtIn && (
                <ChevronRight className="size-4 text-ink-4 rtl:-scale-x-100" />
              )}
            </button>
          ))}
        </Section>
      )}
      <Section title={t('decks.preset')}>
        <PresetPicker deckId={deckId} presetId={deck.presetId} />
      </Section>
      <Section title={t('decks.settings')}>
        <StudySettings
          effective={shown}
          own={{ ...(deck.settings as Own), ...draft }}
          onSet={(key, value) => setDraft((now) => ({ ...now, [key]: value }))}
        />
        {edited && (
          <div className="flex justify-end gap-2 pt-3">
            <Button variant="ghost" size="sm" onClick={() => setDraft({})}>
              {t('dialog.cancel')}
            </Button>
            <Button size="sm" onClick={save}>
              {t('decks.saveSettings')}
            </Button>
          </div>
        )}
      </Section>
    </div>
  )
}

/** The deck's ⋯ menu: rename, change colour, move, delete. */
function DeckMenu({
  deck,
}: {
  deck: { id: string; name: string; color: DeckColor; parentId: string | null }
}) {
  const t = useT()
  const { bus } = useDevice()
  const [open, setOpen] = useState<'rename' | 'move' | 'delete' | null>(null)
  const fail = (error: unknown) => reportFailure(t, error)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t('decks.more')}
            className="flex size-8 items-center justify-center rounded-md text-ink-3 hover:bg-pane"
          >
            <MoreHorizontal className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setOpen('rename')}>
            {t('decks.rename')}
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>{t('decks.color')}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="grid grid-cols-3 gap-1 p-1.5">
              {deckColors.map((color) => (
                <DropdownMenuItem
                  key={color}
                  aria-label={t(`color.${color}`)}
                  className={cn('justify-center p-1', color === deck.color && 'bg-pane')}
                  onSelect={() =>
                    void bus.execute('deck.color.set', { deckId: deck.id, color }).catch(fail)
                  }
                >
                  <Swatch color={color} className="size-7" />
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem onSelect={() => setOpen('move')}>{t('decks.move')}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-red" onSelect={() => setOpen('delete')}>
            {t('decks.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <RenameDialog
        title={t('decks.renameTitle')}
        value={deck.name}
        open={open === 'rename'}
        onClose={() => setOpen(null)}
        onRename={(name) => bus.execute('deck.rename', { deckId: deck.id, name })}
      />
      <MoveDeckDialog deck={deck} open={open === 'move'} onClose={() => setOpen(null)} />
      <DeleteDeckDialog deck={deck} open={open === 'delete'} onClose={() => setOpen(null)} />
    </>
  )
}

/** A name to change (a deck, a preset). */
function RenameDialog({
  title,
  value,
  open,
  onClose,
  onRename,
}: {
  title: string
  value: string
  open: boolean
  onClose: () => void
  onRename: (name: string) => Promise<unknown>
}) {
  const t = useT()
  const [name, setName] = useState(value)
  // Each time it opens, the current name (the dialog stays mounted, and can be another preset's).
  useEffect(() => {
    if (open) setName(value)
  }, [open, value])
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{title}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (!name.trim()) return
            onRename(name.trim())
              .then(onClose)
              .catch((error: unknown) => reportFailure(t, error))
          }}
        >
          <Input
            dir="auto"
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('dialog.cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim() || name.trim() === value}>
              {t('decks.rename')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

type DeckTree = readonly { id: string; children: DeckTree }[]

/** A deck in the deck tree (`deck.list`). */
function findDeck(tree: DeckTree, deckId: string): DeckTree[number] | undefined {
  for (const deck of tree) {
    if (deck.id === deckId) return deck
    const below = findDeck(deck.children, deckId)
    if (below) return below
  }
  return undefined
}

/** A deck and every deck under it. */
function useSubtree(deckId: string): ReadonlySet<string> | undefined {
  const tree = useQuery('deck.list', undefined)
  return useMemo(() => {
    if (!tree) return undefined
    const under = new Set<string>()
    const add = (deck: DeckTree[number]) => {
      under.add(deck.id)
      for (const child of deck.children) add(child)
    }
    const deck = findDeck(tree, deckId)
    if (deck) add(deck)
    else under.add(deckId)
    return under
  }, [tree, deckId])
}

/** Move: under another deck, or to the top level. */
function MoveDeckDialog({
  deck,
  open,
  onClose,
}: {
  deck: { id: string; parentId: string | null }
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const long = useLongChanges()
  const [parentId, setParentId] = useState<string | null>(deck.parentId)
  // Not into itself or a deck under it.
  const subtree = useSubtree(deck.id)
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('decks.moveTitle')}</DialogTitle>
          <DialogDescription>{t('decks.moveBody')}</DialogDescription>
        </DialogHeader>
        <DeckSelect
          value={parentId}
          onChange={setParentId}
          none={t('newDeck.topLevel')}
          exclude={subtree}
        />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t('dialog.cancel')}
          </Button>
          <Button
            disabled={parentId === deck.parentId}
            onClick={() =>
              void long
                .run('deck.move', { deckId: deck.id, parentId })
                // Cancelled (asked, or while it recalculated): nothing moved, so it stays open.
                .then((moved) => moved && onClose())
                .catch((error: unknown) => reportFailure(t, error))
            }
          >
            {t('decks.move')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Delete: the deck and its subdecks, their cards deleted or moved to another deck. */
function DeleteDeckDialog({
  deck,
  open,
  onClose,
}: {
  deck: { id: string; name: string }
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [cards, setCards] = useState<'delete' | 'moveTo'>('delete')
  const [target, setTarget] = useState<string | null>(null)
  // Off by default: the history stays, stats go on counting it.
  const [withHistory, setWithHistory] = useState(false)
  // A purge under way: how far its recalculation is (0 to 1), null until it reports.
  const [purging, setPurging] = useState<{ share: number | null } | null>(null)
  const purge = cards === 'delete' && withHistory
  // The deck's subdecks go with it: none of them can take its cards.
  const doomed = useSubtree(deck.id)
  const ready =
    cards === 'delete' || (target !== null && doomed !== undefined && !doomed.has(target))
  return (
    <AlertDialog open={open} onOpenChange={(on) => !on && !purging && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('decks.deleteTitle', { deck: deck.name })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t(purge ? 'decks.purgeBody' : 'decks.deleteBody')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <RadioGroup value={cards} onValueChange={(v) => setCards(v as 'delete' | 'moveTo')}>
          <label className="flex items-center gap-2.5 text-[13.5px]">
            <RadioGroupItem value="delete" />
            {t('decks.deleteCards')}
          </label>
          <label className="flex items-center gap-2.5 text-[13.5px]">
            <RadioGroupItem value="moveTo" />
            {t('decks.moveCards')}
          </label>
        </RadioGroup>
        {cards === 'delete' && (
          <label className="flex items-start gap-2.5 text-[13.5px]">
            <Checkbox
              className="mt-0.5"
              checked={withHistory}
              onCheckedChange={(state) => setWithHistory(state === true)}
            />
            <span className="flex flex-col gap-0.5">
              {t('decks.deleteHistory')}
              <span className="text-[12.5px] text-ink-3">{t('decks.deleteHistoryHint')}</span>
              {purge && (
                <span className="text-[12.5px] font-medium text-red">{t('decks.cantUndo')}</span>
              )}
            </span>
          </label>
        )}
        {purging && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] text-ink-3">{t('decks.purging')}</span>
            <Progress value={purging.share === null ? null : purging.share * 100} />
          </div>
        )}
        {cards === 'moveTo' && (
          <DeckSelect value={target} onChange={setTarget} exclude={doomed ?? new Set([deck.id])} />
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={purging !== null}>{t('dialog.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={!ready || purging !== null}
            className="bg-red text-on-red hover:bg-red/90"
            onClick={(event) => {
              if (!purge) {
                void bus
                  .execute(
                    'deck.delete',
                    {
                      deckId: deck.id,
                      cards,
                      ...(cards === 'moveTo' && target ? { targetDeckId: target } : {}),
                    },
                    { confirmed: true },
                  )
                  .then(() => bus.execute('nav.decks.open'))
                  .catch((error: unknown) => reportFailure(t, error))
                return
              }
              // The dialog stays, with its progress, until the purge is done.
              event.preventDefault()
              setPurging({ share: null })
              void bus
                .execute(
                  'deck.purge',
                  { deckId: deck.id },
                  {
                    confirmed: true,
                    onProgress: ({ done, total }) =>
                      setPurging({ share: total ? done / total : null }),
                  },
                )
                .then(() => bus.execute('nav.decks.open'))
                .catch((error: unknown) => reportFailure(t, error))
                .finally(() => {
                  setPurging(null)
                  onClose()
                })
            }}
          >
            {t('decks.delete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/**
 * The deck's preset (Anki's options groups): none, or one shared with other decks; editing a
 * preset changes it for every deck using it.
 */
function PresetPicker({ deckId, presetId }: { deckId: string; presetId: string | null }) {
  const t = useT()
  const { bus } = useDevice()
  const long = useLongChanges()
  const presets = useQuery('preset.list', undefined)
  const preset = presets?.find((p) => p.id === presetId)
  const [open, setOpen] = useState<'edit' | 'new' | 'rename' | 'delete' | null>(null)
  const [name, setName] = useState('')
  /**
   * The new preset's id, chosen when the dialog opens: submitting again after a cancelled
   * assignment gets the same preset back rather than a second one.
   */
  const [newPresetId, setNewPresetId] = useState('')
  const fail = (error: unknown) => reportFailure(t, error)
  return (
    <div className="flex flex-col gap-2">
      <Select
        value={presetId ?? NONE}
        onValueChange={(id) =>
          void long
            .run('deck.preset.set', { deckId, presetId: id === NONE ? null : id })
            .catch(fail)
        }
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t('decks.noPreset')}</SelectItem>
          {(presets ?? []).map((p) => (
            <SelectItem key={p.id} value={p.id}>
              <span dir="auto">{p.name}</span>
              <span className="text-ink-4">· {t('decks.presetDecks', { count: p.decks })}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-[12.5px]">
        {preset && (
          <>
            <button
              type="button"
              className="text-brand-text hover:underline"
              onClick={() => setOpen('edit')}
            >
              {t('decks.editPreset')}
            </button>
            <button
              type="button"
              className="text-brand-text hover:underline"
              onClick={() => setOpen('rename')}
            >
              {t('decks.rename')}
            </button>
            <button
              type="button"
              className="text-red hover:underline"
              onClick={() => setOpen('delete')}
            >
              {t('decks.delete')}
            </button>
          </>
        )}
        <button
          type="button"
          className="text-brand-text hover:underline"
          onClick={() => {
            setName('')
            setNewPresetId(crypto.randomUUID())
            setOpen('new')
          }}
        >
          {t('decks.newPreset')}
        </button>
      </div>
      {preset && (
        <PresetDialog presetId={preset.id} open={open === 'edit'} onClose={() => setOpen(null)} />
      )}
      {preset && (
        <RenameDialog
          title={t('decks.renamePreset')}
          value={preset.name}
          open={open === 'rename'}
          onClose={() => setOpen(null)}
          onRename={(next) => bus.execute('preset.rename', { presetId: preset.id, name: next })}
        />
      )}
      {preset && (
        <AlertDialog open={open === 'delete'} onOpenChange={(on) => !on && setOpen(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t('decks.deletePresetTitle', { preset: preset.name })}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t('decks.deletePresetBody', { count: preset.decks })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
              <AlertDialogAction
                className="bg-red text-on-red hover:bg-red/90"
                onClick={() =>
                  void bus
                    .execute('preset.delete', { presetId: preset.id }, { confirmed: true })
                    .catch(fail)
                }
              >
                {t('decks.delete')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      <Dialog open={open === 'new'} onOpenChange={(on) => !on && setOpen(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('decks.newPreset')}</DialogTitle>
            <DialogDescription>{t('decks.newPresetBody')}</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              if (!name.trim()) return
              bus
                .execute('preset.create', { name: name.trim(), presetId: newPresetId })
                .then(({ presetId: id }) => long.run('deck.preset.set', { deckId, presetId: id }))
                // Cancelled: the preset exists but the deck doesn't use it yet, so it stays open.
                .then((assigned) => assigned && setOpen(null))
                .catch(fail)
            }}
          >
            <Input
              dir="auto"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(null)}>
                {t('dialog.cancel')}
              </Button>
              <Button type="submit" disabled={!name.trim()}>
                {t('decks.createPreset')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
