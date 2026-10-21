import { CommandKeys } from '@/components/CommandKeys'
import { colorsOf, type ReviewRating } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { cn } from 'cn'
import { Eye, PenLine } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useQuery, useQueryOrNull } from '@/lib/read'
import { usePhone } from '@/lib/phone'
import { useScreenKeys } from '@/lib/shortcuts'
import { Face, useCardFaces } from '@/components/CardFace'
import { MarkdownField } from './MarkdownField'
import { NoteTypeDialog } from './NoteTypeDialog'
import { TopicsInput } from './TopicsInput'
import { DeckSelect } from '@/components/DeckSelect'
import { FieldLabel } from '@/components/FieldLabel'
import { useNoteTypeName } from '@/lib/noteTypes'

interface Draft {
  cardId: string
  noteId: string
  fields: Record<string, string>
  tags: string[]
  deckId: string
}

/** Tags are a set: the store keeps them sorted, the editor in the order they were added. */
const sameTags = (a: readonly string[], b: readonly string[]) =>
  JSON.stringify(a.toSorted()) === JSON.stringify(b.toSorted())

/** The fields the edit changed: a field it leaves empty and the note doesn't have isn't one. */
const editedFields = (edit: Draft, base: Draft) =>
  Object.fromEntries(
    Object.entries(edit.fields).filter(([name, value]) => (base.fields[name] ?? '') !== value),
  )

const sameDraft = (a: Draft, b: Draft) =>
  a.deckId === b.deckId &&
  Object.keys(editedFields(a, b)).length === 0 &&
  Object.keys(editedFields(b, a)).length === 0 &&
  sameTags(a.tags, b.tags)

/** The class a previewed card's scoped styles name. */
const SCOPE = 'editor-card'

/**
 * The card editor (06 §6): the card's note (fields by its note type, tags), its deck, its info
 * and history. Edits wait for Save (⌘S) or Discard; leaving the card with changes (another card,
 * closing) saves them, as Anki does.
 */
export function CardEditor({
  cardId,
  header,
  controls,
  escapeCloses = true,
  onClose,
}: {
  cardId: string
  /** What sits in the header after the title: position, previous / next. */
  header?: ReactNode
  /** What ends the header: window controls (full screen, close). */
  controls?: ReactNode
  /** Whether Esc closes it; Browse gives Esc to the selection first. */
  escapeCloses?: boolean
  onClose?: () => void
}) {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
  const root = useRef<HTMLDivElement>(null)
  // Null once the card is gone (deleted here or by a sync): the editor says so.
  const card = useQueryOrNull('card.get', { cardId })
  const noteType = useQuery('noteType.get', card ? { noteTypeId: card.noteTypeId } : null)
  const noteTypes = useQuery('noteType.list', undefined)
  const typeName = useNoteTypeName()
  const [preview, setPreview] = useState(false)
  const [changingType, setChangingType] = useState<string | null>(null)

  // What's saved, and what's being edited (null: nothing changed yet).
  const saved: Draft | null = useMemo(
    () =>
      card
        ? {
            cardId,
            noteId: card.noteId,
            fields: card.fields,
            tags: card.tags,
            deckId: card.deckId,
          }
        : null,
    [card, cardId],
  )
  const [draft, setDraft] = useState<Draft | null>(null)
  const current = draft?.cardId === cardId ? draft : saved
  const dirty = Boolean(draft && saved && draft.cardId === cardId && !sameDraft(draft, saved))

  // One command, one undo step: it changes only what differs from the stored note and card.
  const save = async (edit: Draft, base: Draft) => {
    const fields = editedFields(edit, base)
    await bus.execute('card.update', {
      cardId: edit.cardId,
      ...(Object.keys(fields).length > 0 ? { fields } : {}),
      ...(sameTags(edit.tags, base.tags) ? {} : { tags: edit.tags }),
      ...(edit.deckId === base.deckId ? {} : { deckId: edit.deckId }),
    })
  }

  // Leaving a card (another one, or closing) saves its changes. What's pending is kept by an
  // effect, not during render: React runs every cleanup before new effects, so the cleanup for
  // the card being left still sees its own changes.
  const pending = useRef<{ edit: Draft; base: Draft } | null>(null)
  const pendingNow = dirty && draft && saved ? { edit: draft, base: saved } : null
  useEffect(() => {
    pending.current = pendingNow
  })
  // Once what's stored matches the edit (after a save), there's nothing left to keep.
  useEffect(() => {
    if (draft && saved && draft.cardId === cardId && sameDraft(draft, saved)) setDraft(null)
  }, [draft, saved, cardId])
  useEffect(
    () => () => {
      const left = pending.current
      if (left) save(left.edit, left.base).catch((error: unknown) => reportFailure(t, error))
      setDraft(null)
    },
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- runs as the card changes or closes
    [cardId],
  )

  const saveNow = async () => {
    if (!pendingNow) return
    const { edit, base } = pendingNow
    try {
      // The draft stays until the stored note matches it (the effect above): cleared now, the
      // fields would show the old note for a moment.
      await save(edit, base)
    } catch (error) {
      reportFailure(t, error)
    }
  }
  const edit = (change: (draft: Draft) => Draft) => {
    if (current) setDraft(change(current))
  }

  useScreenKeys(
    'cardEditor',
    {
      'card.update': () => void saveNow(),
      'ui.cardEditor.close': () => escapeCloses && onClose?.(),
    },
    {},
    root,
  )
  useScreenKeys(
    'cardForm',
    {
      'ui.editor.preview.set': () => void bus.execute('ui.editor.preview.set').catch(console.error),
    },
    {},
    root,
  )

  return (
    <div ref={root} className="flex h-full min-h-0 flex-col">
      {phone ? (
        // M09: Cancel throws the changes away, Save keeps them; both close.
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line-soft px-4">
          <button
            type="button"
            className="text-[15px] text-brand-text"
            onClick={() => {
              setDraft(null)
              pending.current = null
              onClose?.()
            }}
          >
            {t('dialog.cancel')}
          </button>
          <span className="flex-1 text-center text-[15px] font-semibold">
            {t('editor.editCard')}
          </span>
          <button
            type="button"
            className="text-[15px] font-semibold text-brand-text"
            onClick={() => void saveNow().then(() => onClose?.())}
          >
            {t('editor.save')}
          </button>
        </div>
      ) : (
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line-soft px-4">
          <span className="text-[13px] font-semibold">{t('editor.card')}</span>
          {header}
          <Button
            variant="ghost"
            size="sm"
            className="ms-auto h-7 gap-1.5 text-[12.5px]"
            onClick={() => setPreview((on) => !on)}
          >
            {preview ? <PenLine className="size-3.5" /> : <Eye className="size-3.5" />}
            {preview ? t('editor.backToEdit') : t('editor.asInReview')}
          </Button>
          {controls}
        </div>
      )}
      {card === null ? (
        <p className="flex-1 px-4 py-6 text-[13.5px] text-ink-4">{t('editor.cardGone')}</p>
      ) : !card || !current || !noteType ? (
        <div className="flex-1" />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4">
          {preview ? (
            <ReviewPreview cardId={cardId} />
          ) : (
            <>
              <div className="flex flex-col gap-1.5">
                <FieldLabel htmlFor="editor-note-type">{t('newCard.noteType')}</FieldLabel>
                <Select value={noteType.id} onValueChange={setChangingType}>
                  <SelectTrigger id="editor-note-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(noteTypes ?? []).map((type) => (
                      <SelectItem key={type.id} value={type.id}>
                        {typeName(type)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {noteType.fields.map((field) => (
                <MarkdownField
                  key={`${cardId}:${field.id}`}
                  label={field.name}
                  format={field.format}
                  value={current.fields[field.name] ?? ''}
                  onChange={(value) =>
                    edit((d) => ({ ...d, fields: { ...d.fields, [field.name]: value } }))
                  }
                  defaultMode="split"
                  media
                  colors={colorsOf(noteType)}
                />
              ))}
              <TopicsInput
                label={t('editor.topics')}
                value={current.tags}
                onChange={(tags) => edit((d) => ({ ...d, tags }))}
              />
              <div className="flex flex-col gap-1.5">
                <FieldLabel htmlFor="editor-deck">{t('newCard.deck')}</FieldLabel>
                <DeckSelect
                  id="editor-deck"
                  value={current.deckId}
                  onChange={(deckId) => deckId && edit((d) => ({ ...d, deckId }))}
                />
              </div>
            </>
          )}
          <CardInfo cardId={cardId} />
        </div>
      )}
      <div
        className={cn(
          'h-14 shrink-0 items-center gap-2 border-t border-line-soft px-4',
          phone ? 'hidden' : 'flex',
        )}
      >
        {dirty && <span className="text-[12.5px] text-amber">{t('editor.unsaved')}</span>}
        <span className="text-[12px] text-ink-4">{!dirty && t('editor.formats')}</span>
        <Button
          variant="ghost"
          className="ms-auto"
          disabled={!dirty}
          onClick={() => setDraft(null)}
        >
          {t('editor.discard')}
        </Button>
        <Button disabled={!dirty} onClick={() => void saveNow()}>
          {t('editor.save')}
          <CommandKeys
            id="card.update"
            className="border-on-brand/30 bg-on-brand/15 text-on-brand"
          />
        </Button>
      </div>
      {card && noteType && changingType && changingType !== noteType.id && (
        <NoteTypeDialog
          noteIds={[card.noteId]}
          from={noteType}
          toId={changingType}
          onClose={() => setChangingType(null)}
        />
      )}
    </div>
  )
}

/** The card as Review shows it: question, then answer. */
function ReviewPreview({ cardId }: { cardId: string }) {
  const faces = useCardFaces(cardId, SCOPE)
  if (!faces) return null
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-line bg-surface px-6 py-5">
      <Face
        html={faces.front}
        scope={SCOPE}
        css={faces.css}
        className="font-serif text-[22px] leading-[1.3]"
      />
      <div className="h-px bg-line-soft" />
      <Face
        html={faces.back}
        scope={SCOPE}
        css={faces.css}
        className="font-serif text-[17px] leading-[1.5]"
      />
    </div>
  )
}

const ratingColors: Record<ReviewRating, string> = {
  again: 'var(--red)',
  hard: 'var(--brown)',
  good: 'var(--accent)',
  easy: 'var(--green)',
}

/**
 * Card info and its history: a square per answer in grade colours (hollow when it didn't
 * reschedule; one from Anki says so on hover), a bar for a reset or a set due date.
 */
export function CardInfo({ cardId }: { cardId: string }) {
  const t = useT()
  const format = useFormat()
  const card = useQuery('card.get', { cardId })
  const history = useQuery('card.timeline.get', { cardId })
  // The square hovered and what it says, shown at once (a `title` waits, and often doesn't come).
  const [hovered, setHovered] = useState<{
    label: string
    left: number
    top: number
    align: 'start' | 'center' | 'end'
  } | null>(null)
  type Entry = NonNullable<typeof history>[number]
  const labelOf = (entry: Entry) =>
    entry.kind === 'review'
      ? [
          t(`review.rating.${entry.rating}`),
          format.date(entry.at, { dateStyle: 'medium' }),
          ...(entry.imported ? [t('editor.history.fromAnki')] : []),
        ].join(' · ')
      : t(entry.kind === 'forget' ? 'editor.history.reset' : 'editor.history.dueDate')
  if (!card) return null
  const rows: [string, string][] = [
    [t('editor.info.reviews'), format.number(card.reps)],
    [t('editor.info.lapses'), format.number(card.lapses)],
    [t('editor.info.interval'), card.state === 'new' ? '—' : format.interval(card.interval)],
    [
      t('editor.info.due'),
      card.due === null ? '—' : format.date(card.due, { dateStyle: 'medium' }),
    ],
    [t('editor.info.stability'), card.stability === null ? '—' : format.interval(card.stability)],
    [
      t('editor.info.difficulty'),
      card.difficulty === null ? '—' : format.number(Math.round(card.difficulty * 10) / 10),
    ],
    [t('editor.info.created'), format.date(card.createdAt, { dateStyle: 'medium' })],
  ]
  return (
    <section className="flex flex-col gap-3">
      <FieldLabel>{t('editor.info')}</FieldLabel>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-ink-4">{label}</dt>
            <dd className="font-mono text-ink-1">{value}</dd>
          </div>
        ))}
      </dl>
      {history && history.length > 0 && (
        <div className="relative" onPointerLeave={() => setHovered(null)}>
          <div className="flex flex-wrap items-center gap-1" aria-label={t('editor.history')}>
            {history.map((entry, i) => {
              const label = labelOf(entry)
              const hover = (event: React.PointerEvent<HTMLSpanElement>) => {
                const mark = event.currentTarget
                const width = mark.parentElement?.clientWidth ?? 0
                const center = mark.offsetLeft + mark.offsetWidth / 2
                setHovered({
                  label,
                  left: center,
                  top: mark.offsetTop,
                  align: center < 80 ? 'start' : center > width - 80 ? 'end' : 'center',
                })
              }
              return entry.kind === 'review' ? (
                <span
                  key={i}
                  aria-label={label}
                  onPointerEnter={hover}
                  className="size-3 rounded-[3px]"
                  style={
                    entry.scheduled
                      ? { background: ratingColors[entry.rating] }
                      : { boxShadow: `inset 0 0 0 1.5px ${ratingColors[entry.rating]}` }
                  }
                />
              ) : (
                <span
                  key={i}
                  aria-label={label}
                  onPointerEnter={hover}
                  className="h-3.5 w-0.5 rounded bg-ink-3"
                />
              )
            })}
          </div>
          {hovered && (
            <div
              className={cn(
                'pointer-events-none absolute z-10 -translate-y-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12px] whitespace-nowrap text-ink-1 shadow-sm',
                hovered.align === 'center' && '-translate-x-1/2',
                hovered.align === 'end' && '-translate-x-full',
              )}
              style={{
                left:
                  hovered.align === 'start' ? 0 : hovered.align === 'end' ? '100%' : hovered.left,
                top: hovered.top - 4,
              }}
            >
              {hovered.label}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
