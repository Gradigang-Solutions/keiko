import { deckColors, effectiveDeckSettings, SCHEDULER_DEFAULTS, type DeckColor } from '@keiko/core'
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
import { RadioGroup, RadioGroupItem } from '@keiko/ui-web/components/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { cn } from 'cn'
import { ArrowLeft, ChevronRight, MoreHorizontal, Play } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { deckTerm } from '@/features/browse/cards'
import { Swatch } from '@/features/create/NewDeck'
import { DeckSelect, NONE } from '@/features/create/shared'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useMinute, useQuery, useQueryOrNull, useRead } from '@/lib/read'
import { useStartReview } from '@/features/review/start'
import { DeckTile } from './Decks'
import { StudySettings, type Own, type StudyKey } from './StudySettings'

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
  const minute = useMinute()
  const startReview = useStartReview()
  const deck = useQueryOrNull('deck.get', { deckId })
  const today = useQuery('review.queue.get', { scope: { deckId } }, [minute])
  const decks = useRead(async ({ synced }) => synced.all('decks'), [])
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
  const subdecks = (decks ?? []).filter((d) => d.parentId === deckId && !d.deleted).length
  const mastery = new Map((topics ?? []).map((topic) => [topic.path, topic]))
  const set = (key: StudyKey, value: unknown) =>
    void bus.execute('deck.settings.update', { deckId, [key]: value }).catch(fail)

  const header = (
    <div className={cn('flex gap-3', phone ? 'flex-col items-center text-center' : 'items-center')}>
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
      {!phone && <DeckMenu deck={deck} />}
    </div>
  )

  return (
    <div
      className={cn(
        'flex flex-col gap-5',
        phone ? 'px-4 pt-3 pb-24' : 'rounded-xl border border-line bg-surface px-5 py-5',
      )}
    >
      {phone && (
        <div className="flex items-center justify-between">
          <button
            type="button"
            className="flex items-center gap-1 text-[15px] text-brand-text"
            onClick={() => void bus.execute('nav.decks.open').catch(console.error)}
          >
            <ArrowLeft className="size-4 rtl:-scale-x-100" />
            {t('screen.decks')}
          </button>
          <DeckMenu deck={deck} />
        </div>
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
              onClick={() => void bus.execute('nav.topics.open').catch(console.error)}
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
      <Section title={t('decks.preset')}>
        <PresetPicker deckId={deckId} presetId={deck.presetId} />
      </Section>
      <Section title={t('decks.settings')}>
        <StudySettings effective={deck.effective} own={deck.settings as Own} onSet={set} />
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

/** A deck and every deck under it. */
function useSubtree(deckId: string): ReadonlySet<string> | undefined {
  return useRead(
    async ({ synced }) => {
      const all = await synced.all('decks')
      const under = new Set([deckId])
      for (let grew = true; grew;) {
        grew = false
        for (const d of all) {
          if (d.parentId && under.has(d.parentId) && !under.has(d.id)) {
            under.add(d.id)
            grew = true
          }
        }
      }
      return under
    },
    [deckId],
  )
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
  const { bus } = useDevice()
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
              void bus
                .execute('deck.move', { deckId: deck.id, parentId })
                .then(onClose)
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
  // The deck's subdecks go with it: none of them can take its cards.
  const doomed = useSubtree(deck.id)
  const ready =
    cards === 'delete' || (target !== null && doomed !== undefined && !doomed.has(target))
  return (
    <AlertDialog open={open} onOpenChange={(on) => !on && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('decks.deleteTitle', { deck: deck.name })}</AlertDialogTitle>
          <AlertDialogDescription>{t('decks.deleteBody')}</AlertDialogDescription>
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
        {cards === 'moveTo' && (
          <DeckSelect value={target} onChange={setTarget} exclude={doomed ?? new Set([deck.id])} />
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={!ready}
            className="bg-red text-white hover:bg-red/90"
            onClick={() =>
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
            }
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
  const presets = useQuery('preset.list', undefined)
  const preset = presets?.find((p) => p.id === presetId)
  const [open, setOpen] = useState<'edit' | 'new' | 'rename' | 'delete' | null>(null)
  const [name, setName] = useState('')
  const fail = (error: unknown) => reportFailure(t, error)
  return (
    <div className="flex flex-col gap-2">
      <Select
        value={presetId ?? NONE}
        onValueChange={(id) =>
          void bus
            .execute('deck.preset.set', { deckId, presetId: id === NONE ? null : id })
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
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12.5px]">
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
                className="bg-red text-white hover:bg-red/90"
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
                .execute('preset.create', { name: name.trim() })
                .then(({ presetId: id }) =>
                  bus.execute('deck.preset.set', { deckId, presetId: id }),
                )
                .then(() => setOpen(null))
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

/** A preset's own settings, over the Review settings; changing one changes every deck using it. */
function PresetDialog({
  presetId,
  open,
  onClose,
}: {
  presetId: string
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const preset = useQuery('preset.get', open ? { presetId } : null)
  const defaults = useRead(
    async ({ settings }) => ({
      scheduler: await settings.get('review.scheduler'),
      desiredRetention: await settings.get('review.retention'),
      learningSteps: await settings.get('review.learningSteps'),
      maxInterval: await settings.get('review.maxInterval'),
      dayStart: await settings.get('general.dayStart'),
    }),
    [],
  )
  // What a deck using only this preset gets: the preset's values, else the Review settings.
  const effective =
    preset && defaults
      ? effectiveDeckSettings(
          new Map([
            [
              'preset',
              {
                id: 'preset',
                deleted: false,
                name: '',
                color: 'blue',
                parentId: null,
                presetId,
                settings: { inheritFromParent: false },
                createdAt: 0,
              } as never,
            ],
          ]),
          'preset',
          { ...SCHEDULER_DEFAULTS, ...defaults },
          new Map([[presetId, preset as never]]),
        )
      : null
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle dir="auto">{preset?.name ?? ''}</DialogTitle>
          <DialogDescription>
            {t('decks.presetBody', { count: preset?.deckIds.length ?? 0 })}
          </DialogDescription>
        </DialogHeader>
        {preset && effective && (
          <StudySettings
            effective={effective}
            own={preset.settings as Own}
            onSet={(key, value) =>
              void bus
                .execute('preset.update', { presetId, [key]: value })
                .catch((error: unknown) => reportFailure(t, error))
            }
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
