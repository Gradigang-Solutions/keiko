import { type DeckColor, deckColors, queryTerm, sameJson } from '@keiko/core'
import { Confirm } from '@/components/Confirm'
import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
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
import { RadioGroup } from '@keiko/ui-web/components/radio-group'
import { SelectItem } from '@keiko/ui-web/components/select'
import { cn } from '@keiko/ui-web/lib/utils'
import { MoreHorizontal, Play } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure, useRun } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useMinute, useQuery, useQueryOrNull } from '@/lib/read'
import { useStartReview } from '@/features/review'
import { type Own, type StudyKey, StudySettings } from './StudySettings'
import { DeckSelect } from '@/components/DeckSelect'
import { DeckTile } from '@/components/DeckTile'
import { PhoneBar } from '@/components/PhoneBar'
import { Swatch } from '@/components/Swatch'
import { useLongChanges } from '@/components/LongChange'
import { IconButton } from '@/components/buttons/IconButton'
import { TextLink } from '@/components/buttons/TextLink'
import { FormDialog } from '@/components/dialogs/FormDialog'
import { NameDialog } from '@/components/dialogs/NameDialog'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Meter } from '@/components/figures/Meter'
import { Metric } from '@/components/figures/Metric'
import { MetricStrip } from '@/components/figures/MetricStrip'
import { RadioOption } from '@/components/forms/RadioOption'
import { NullableSelect } from '@/components/forms/select/NullableSelect'
import { Page } from '@/components/page/Page'
import { Panel } from '@/components/panel/Panel'
import { Section } from '@/components/panel/Section'
import { ChevronForward } from '@/components/rows/ChevronForward'
import { PresetDialog } from './PresetDialog'

export function DeckDetail({ deckId, phone }: { deckId: string; phone: boolean }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const long = useLongChanges()
  const minute = useMinute()
  const startReview = useStartReview()
  const deck = useQueryOrNull('deck.get', { deckId })
  const [draft, setDraft] = useState<Own>({})
  useEffect(() => setDraft({}), [deckId])
  const today = useQuery('review.queue.get', { scope: { deckId } }, [minute])
  const tree = useQuery('deck.list', undefined)
  const topics = useQuery('topic.list', { sort: 'name' })
  const fail = (error: unknown) => reportFailure(t, error)
  if (deck === null) {
    return (
      <EmptyNote dashed space="roomy">
        {t('screen.notFound')}
      </EmptyNote>
    )
  }
  if (!deck) return null
  const subdecks = (tree && findDeck(tree, deckId)?.children.length) ?? 0
  const mastery = new Map((topics ?? []).map((topic) => [topic.path, topic]))
  const edits = Object.fromEntries(
    Object.entries(draft).filter(
      ([key, value]) => !sameJson(value ?? null, (deck.settings as Own)[key as StudyKey] ?? null),
    ),
  )
  const edited = Object.keys(edits).length > 0
  const shown = {
    ...deck.effective,
    ...Object.fromEntries(Object.entries(draft).filter(([, value]) => value != null)),
  } as typeof deck.effective
  const save = () =>
    void long
      .run('deck.settings.update', { deckId, ...edits })
      .then((saved) => {
        // A declined recalculation keeps the edits.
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
          className={cn('font-semibold', phone ? 'text-title' : 'truncate text-reading')}
        >
          {deck.name}
        </h1>
        <p className="text-ui text-ink-4">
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

  const body = (
    <>
      {phone && (
        <PhoneBar
          back={{
            label: t('screen.decks'),
            onBack: () => run('nav.decks.open'),
          }}
        />
      )}
      {header}
      <MetricStrip columns={4} padding="snug">
        {(
          [
            [today?.review, t('decks.due'), 'normal'],
            [today?.learning, t('decks.learning'), 'warn'],
            [today?.new, t('decks.new'), 'brand'],
            [deck.total, t('decks.total'), 'normal'],
          ] as const
        ).map(([value, label, tone], i) => (
          <Metric
            key={i}
            look="cell"
            size="title"
            tone={tone}
            label={label}
            value={value === undefined ? '–' : format.number(value)}
          />
        ))}
      </MetricStrip>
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
          onClick={() => run('nav.browse.open', { query: queryTerm('deck', deck.path) })}
        >
          {t(phone ? 'decks.cards' : 'decks.browse')}
        </Button>
      </div>
      {deck.topTopics.length > 0 && (
        <Section
          title={t('decks.topics')}
          heading="label"
          end={
            <TextLink onClick={() => run('nav.topics.open', { deckId: deck.id })}>
              {t('decks.allTopics', { count: deck.topics })}
            </TextLink>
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
                onClick={() => known && run('nav.topic.open', { topicId: known.id })}
              >
                <span dir="auto" className="min-w-0 flex-1 truncate font-mono text-ui">
                  {topic.path}
                </span>
                <span className="text-meta text-ink-4">
                  {t('home.cards', { count: topic.cards })}
                </span>
                {known && <Meter value={known.mastery / 100} fill="bg-green" className="w-16" />}
                {phone && <ChevronForward />}
              </button>
            )
          })}
        </Section>
      )}
      {deck.noteTypes.length > 0 && (
        <Section title={t('decks.noteTypes')} heading="label">
          {deck.noteTypes.map((type) => (
            <button
              key={type.id}
              type="button"
              disabled={type.builtIn}
              className="flex items-center gap-3 rounded-md px-1 py-1 text-start hover:bg-pane disabled:hover:bg-transparent"
              onClick={() => run('nav.noteType.open', { noteTypeId: type.id })}
            >
              <span dir="auto" className="min-w-0 flex-1 truncate text-ui">
                {type.name}
              </span>
              {type.builtIn && (
                <span className="text-meta text-ink-4">{t('noteTypes.builtInGroup')}</span>
              )}
              <span className="text-meta text-ink-4">
                {t('settings.notesCount', { count: type.notes })}
              </span>
              {phone && !type.builtIn && <ChevronForward />}
            </button>
          ))}
        </Section>
      )}
      <Section title={t('decks.preset')} heading="label">
        <PresetPicker deckId={deckId} presetId={deck.presetId} />
      </Section>
      <Section title={t('decks.settings')} heading="label">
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
    </>
  )
  return phone ? (
    <Page layout="phone" top="tight">
      {body}
    </Page>
  ) : (
    <Panel pad="normal">{body}</Panel>
  )
}

function DeckMenu({
  deck,
}: {
  deck: { id: string; name: string; color: DeckColor; parentId: string | null }
}) {
  const t = useT()
  const { bus } = useDevice()
  const run = useRun()
  const [open, setOpen] = useState<'rename' | 'move' | 'delete' | null>(null)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label={t('decks.more')}>
            <MoreHorizontal />
          </IconButton>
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
                  onSelect={() => run('deck.color.set', { deckId: deck.id, color })}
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
      <NameDialog
        title={t('decks.renameTitle')}
        initial={deck.name}
        submitLabel={t('decks.rename')}
        open={open === 'rename'}
        onClose={() => setOpen(null)}
        onSubmit={(name) => bus.execute('deck.rename', { deckId: deck.id, name })}
      />
      <MoveDeckDialog deck={deck} open={open === 'move'} onClose={() => setOpen(null)} />
      <DeleteDeckDialog deck={deck} open={open === 'delete'} onClose={() => setOpen(null)} />
    </>
  )
}

type DeckTree = readonly { id: string; children: DeckTree }[]

function findDeck(tree: DeckTree, deckId: string): DeckTree[number] | undefined {
  for (const deck of tree) {
    if (deck.id === deckId) return deck
    const below = findDeck(deck.children, deckId)
    if (below) return below
  }
  return undefined
}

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
  const subtree = useSubtree(deck.id)
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('decks.moveTitle')}
      description={t('decks.moveBody')}
      submitLabel={t('decks.move')}
      submitDisabled={parentId === deck.parentId}
      onSubmit={() =>
        void long
          .run('deck.move', { deckId: deck.id, parentId })
          // Cancelled: nothing moved, so it stays open.
          .then((moved) => moved && onClose())
          .catch((error: unknown) => reportFailure(t, error))
      }
    >
      <DeckSelect
        value={parentId}
        onChange={setParentId}
        none={t('newDeck.topLevel')}
        exclude={subtree}
      />
    </FormDialog>
  )
}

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
  const [withHistory, setWithHistory] = useState(false)
  const [purging, setPurging] = useState<{ share: number | null } | null>(null)
  const purge = cards === 'delete' && withHistory
  const doomed = useSubtree(deck.id)
  const ready =
    cards === 'delete' || (target !== null && doomed !== undefined && !doomed.has(target))
  return (
    <Confirm
      open={open}
      onOpenChange={(on) => !on && onClose()}
      title={t('decks.deleteTitle', { deck: deck.name })}
      body={t(purge ? 'decks.purgeBody' : 'decks.deleteBody')}
      action={t('decks.delete')}
      destructive
      disabled={!ready}
      busy={purging !== null}
      stay={purge}
      onConfirm={() => {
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
        setPurging({ share: null })
        void bus
          .execute(
            'deck.purge',
            { deckId: deck.id },
            {
              confirmed: true,
              onProgress: ({ done, total }) => setPurging({ share: total ? done / total : null }),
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
      <RadioGroup value={cards} onValueChange={(v) => setCards(v as 'delete' | 'moveTo')}>
        <RadioOption value="delete">{t('decks.deleteCards')}</RadioOption>
        <RadioOption value="moveTo">{t('decks.moveCards')}</RadioOption>
      </RadioGroup>
      {cards === 'delete' && (
        <label className="flex items-start gap-2.5 text-body">
          <Checkbox
            className="mt-0.5"
            checked={withHistory}
            onCheckedChange={(state) => setWithHistory(state === true)}
          />
          <span className="flex flex-col gap-0.5">
            {t('decks.deleteHistory')}
            <span className="text-ui text-ink-3">{t('decks.deleteHistoryHint')}</span>
            {purge && <span className="text-ui font-medium text-red">{t('decks.cantUndo')}</span>}
          </span>
        </label>
      )}
      {purging && (
        <div className="flex flex-col gap-1.5">
          <span className="text-ui text-ink-3">{t('decks.purging')}</span>
          <Progress value={purging.share === null ? null : purging.share * 100} />
        </div>
      )}
      {cards === 'moveTo' && (
        <DeckSelect value={target} onChange={setTarget} exclude={doomed ?? new Set([deck.id])} />
      )}
    </Confirm>
  )
}

function PresetPicker({ deckId, presetId }: { deckId: string; presetId: string | null }) {
  const t = useT()
  const { bus } = useDevice()
  const long = useLongChanges()
  const presets = useQuery('preset.list', undefined)
  const preset = presets?.find((p) => p.id === presetId)
  const [open, setOpen] = useState<'edit' | 'new' | 'rename' | 'delete' | null>(null)
  const [name, setName] = useState('')
  /** Chosen on open, so a retry after a cancelled assignment reuses the preset. */
  const [newPresetId, setNewPresetId] = useState('')
  const fail = (error: unknown) => reportFailure(t, error)
  return (
    <div className="flex flex-col gap-2">
      <NullableSelect
        value={presetId}
        none={t('decks.noPreset')}
        onChange={(id) => void long.run('deck.preset.set', { deckId, presetId: id }).catch(fail)}
      >
        {(presets ?? []).map((p) => (
          <SelectItem key={p.id} value={p.id}>
            <span dir="auto">{p.name}</span>
            <span className="text-ink-4">· {t('decks.presetDecks', { count: p.decks })}</span>
          </SelectItem>
        ))}
      </NullableSelect>
      <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
        {preset && (
          <>
            <TextLink onClick={() => setOpen('edit')}>{t('decks.editPreset')}</TextLink>
            <TextLink onClick={() => setOpen('rename')}>{t('decks.rename')}</TextLink>
            <TextLink tone="danger" onClick={() => setOpen('delete')}>
              {t('decks.delete')}
            </TextLink>
          </>
        )}
        <TextLink
          onClick={() => {
            setName('')
            setNewPresetId(crypto.randomUUID())
            setOpen('new')
          }}
        >
          {t('decks.newPreset')}
        </TextLink>
      </div>
      {preset && (
        <PresetDialog presetId={preset.id} open={open === 'edit'} onClose={() => setOpen(null)} />
      )}
      {preset && (
        <NameDialog
          title={t('decks.renamePreset')}
          initial={preset.name}
          submitLabel={t('decks.rename')}
          open={open === 'rename'}
          onClose={() => setOpen(null)}
          onSubmit={(next) => bus.execute('preset.rename', { presetId: preset.id, name: next })}
        />
      )}
      {preset && (
        <Confirm
          open={open === 'delete'}
          onOpenChange={(on) => !on && setOpen(null)}
          title={t('decks.deletePresetTitle', { preset: preset.name })}
          body={t('decks.deletePresetBody', { count: preset.decks })}
          action={t('decks.delete')}
          destructive
          onConfirm={() =>
            void long.run('preset.delete', { presetId: preset.id }, { confirmed: true }).catch(fail)
          }
        />
      )}
      <FormDialog
        open={open === 'new'}
        onClose={() => setOpen(null)}
        title={t('decks.newPreset')}
        description={t('decks.newPresetBody')}
        width="sm"
        gap="4"
        submitLabel={t('decks.createPreset')}
        submitDisabled={!name.trim()}
        onSubmit={() =>
          void bus
            .execute('preset.create', { name: name.trim(), presetId: newPresetId })
            .then(({ presetId: id }) => long.run('deck.preset.set', { deckId, presetId: id }))
            // Cancelled: the preset exists but the deck doesn't use it yet, so it stays open.
            .then((assigned) => assigned && setOpen(null))
            .catch(fail)
        }
      >
        <Input
          dir="auto"
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </FormDialog>
    </div>
  )
}
