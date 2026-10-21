import { DEFAULT_DECK_COLOR, DEFAULT_NEW_PER_DAY, type DeckColor, deckColors } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { Dialog, DialogFooter } from '@keiko/ui-web/components/dialog'
import { Input } from '@keiko/ui-web/components/input'
import { Popover, PopoverContent, PopoverTrigger } from '@keiko/ui-web/components/popover'
import { cn } from 'cn'
import { Check, ChevronDown, Sparkle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useQuery, useQueryOrNull, useSettingValue } from '@/lib/read'
import { DeckSelect } from '@/components/DeckSelect'
import { ModalFrame } from '@/components/ModalFrame'
import { FieldLabel } from '@/components/FieldLabel'
import { Swatch } from '@/components/Swatch'

/** The nine deck colours in a small grid, behind a swatch button. */
export function ColorPicker({
  value,
  onChange,
  label,
}: {
  value: DeckColor
  onChange: (color: DeckColor) => void
  label: string
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className="flex h-9 items-center gap-1 rounded-md border border-line bg-surface ps-1.5 pe-1 hover:bg-pane"
        >
          <Swatch color={value} className="size-6" />
          <ChevronDown className="size-3.5 text-ink-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="grid w-auto grid-cols-3 gap-1.5 p-2">
        {deckColors.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={t(`color.${color}`)}
            aria-pressed={color === value}
            className="relative rounded-md p-0.5 hover:bg-pane"
            onClick={() => {
              onChange(color)
              setOpen(false)
            }}
          >
            <Swatch color={color} className="size-8" />
            {color === value && (
              <Check className="absolute -end-0.5 -top-0.5 size-3.5 rounded-full bg-surface text-ink-1" />
            )}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}

/** New deck (10c): a name and colour, an optional parent, and the settings it inherits. */
export function NewDeckDialog({
  request,
  onClose,
}: {
  request: { parentId?: string | undefined } | null
  onClose: () => void
}) {
  const t = useT()
  const [canSubmit, setCanSubmit] = useState(false)
  const [building, setBuilding] = useState(false)
  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <ModalFrame
        title={t('newDeck.title')}
        description={t('newDeck.body')}
        width="sm:max-w-[560px]"
        phoneLayout="sheet"
        form="new-deck"
        action={t(building ? 'newDeck.build' : 'newDeck.createShort')}
        canSubmit={canSubmit}
        onCancel={onClose}
      >
        {request && (
          <NewDeckForm
            parentId={request.parentId ?? null}
            onClose={onClose}
            onReady={setCanSubmit}
            onBuilding={setBuilding}
          />
        )}
      </ModalFrame>
    </Dialog>
  )
}

function NewDeckForm({
  parentId: initial,
  onClose,
  onReady,
  onBuilding,
}: {
  parentId: string | null
  onClose: () => void
  /** Whether the form can be submitted, for a submit button outside it (on a phone). */
  onReady: (ready: boolean) => void
  /** Whether it builds the deck with AI, for that button's label. */
  onBuilding: (building: boolean) => void
}) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const [name, setName] = useState('')
  const [parentId, setParentId] = useState<string | null>(initial)
  const parent = useQueryOrNull('deck.get', parentId ? { deckId: parentId } : null)
  const [chosen, setChosen] = useState<DeckColor | null>(null)
  // A subdeck takes its parent's colour unless one is chosen.
  const color = chosen ?? (parentId && parent ? parent.color : DEFAULT_DECK_COLOR)
  const presets = useQuery('preset.list', undefined)
  const retention = useSettingValue('review.retention')
  const [busy, setBusy] = useState(false)
  // Build with AI (while AI is on): the AI proposes the deck, so nothing is made until it's accepted.
  const ai = useSettingValue('ai.enabled') === true
  const [start, setStart] = useState<'empty' | 'ai'>('empty')
  const building = ai && start === 'ai'

  // What the new deck starts with: its parent's settings, else the Review settings.
  const inherited =
    parentId && parent
      ? {
          preset: presets?.find((p) => p.id === parent.presetId)?.name ?? null,
          newPerDay: parent.effective.newPerDay,
          retention: parent.effective.desiredRetention,
        }
      : retention !== undefined
        ? { preset: null, newPerDay: DEFAULT_NEW_PER_DAY, retention }
        : null

  const ready = Boolean(name.trim()) && !busy
  useEffect(() => onReady(ready), [ready, onReady])
  useEffect(() => onBuilding(building), [building, onBuilding])

  const submit = async () => {
    if (!name.trim() || busy) return
    if (building) {
      const chatId = crypto.randomUUID()
      onClose()
      void bus
        .execute('ai.deck.draft', {
          chatId,
          deck: { name: name.trim(), color, ...(parentId ? { parentId } : {}) },
        })
        .catch((error: unknown) => reportFailure(t, error))
      void bus.execute('nav.ai.open', { chatId }).catch(console.error)
      return
    }
    setBusy(true)
    try {
      const { deckId } = await bus.execute('deck.create', {
        name: name.trim(),
        color,
        ...(parentId ? { parentId } : {}),
      })
      onClose()
      await bus.execute('nav.deck.open', { deckId })
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      id="new-deck"
      className="flex flex-col gap-[18px]"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="new-deck-name">{t('newDeck.name')}</FieldLabel>
        <div className="flex gap-2">
          <Input
            id="new-deck-name"
            dir="auto"
            autoFocus
            value={name}
            maxLength={100}
            placeholder={t('newDeck.namePlaceholder')}
            onChange={(event) => setName(event.target.value)}
          />
          <ColorPicker value={color} onChange={setChosen} label={t('newDeck.color')} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="new-deck-parent">{t('newDeck.inside')}</FieldLabel>
        <DeckSelect
          id="new-deck-parent"
          value={parentId}
          onChange={setParentId}
          none={t('newDeck.topLevel')}
        />
      </div>
      {ai && (
        <div className="flex flex-col gap-1.5">
          <FieldLabel>{t('newDeck.startWith')}</FieldLabel>
          <div role="radiogroup" className="grid grid-cols-2 gap-2">
            {(['empty', 'ai'] as const).map((way) => (
              <button
                key={way}
                type="button"
                role="radio"
                aria-checked={start === way}
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-3 py-2.5 text-start text-[13.5px]',
                  start === way
                    ? 'border-brand bg-brand-soft text-ink-1'
                    : 'border-line text-ink-2 hover:bg-pane',
                )}
                onClick={() => setStart(way)}
              >
                {way === 'ai' && <Sparkle className="size-3.5 text-brand-text" />}
                {t(way === 'empty' ? 'newDeck.startEmpty' : 'newDeck.startAi')}
              </button>
            ))}
          </div>
        </div>
      )}
      {inherited && (
        <div className="flex flex-col gap-1.5">
          <FieldLabel>{t('newDeck.settings')}</FieldLabel>
          <p className="rounded-md bg-pane px-3 py-2.5 text-[13px] text-ink-3">
            {t(parentId ? 'newDeck.inheritsParent' : 'newDeck.inheritsReview', {
              preset: inherited.preset ?? t('deck.noPreset'),
              newPerDay: format.number(inherited.newPerDay),
              retention: format.percent(inherited.retention),
            })}
          </p>
        </div>
      )}
      <DialogFooter className="hidden items-center gap-3 sm:flex sm:justify-start">
        <span className="text-[12px] text-ink-4">{t('newDeck.later')}</span>
        <Button type="button" variant="ghost" className="ms-auto" onClick={onClose}>
          {t('dialog.cancel')}
        </Button>
        <Button type="submit" disabled={!name.trim() || busy}>
          {t(building ? 'newDeck.build' : 'newDeck.create')}
        </Button>
      </DialogFooter>
    </form>
  )
}
