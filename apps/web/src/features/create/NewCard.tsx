import { CommandKeys } from '@/components/CommandKeys'
import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { Dialog, DialogFooter } from '@keiko/ui-web/components/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect, useRef, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { MarkdownField, TopicsInput } from '@/features/editor'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQueries, useQuery } from '@/lib/read'
import { useScreenKeys } from '@/lib/shortcuts'
import { saveView, useView } from '@/lib/views'
import { DeckSelect, useDeckOptions } from '@/components/DeckSelect'
import { ModalFrame } from '@/components/ModalFrame'
import { FieldLabel } from '@/components/FieldLabel'
import { useNoteTypeName } from '@/lib/noteTypes'

export interface NewCardRequest {
  deckId?: string | undefined
  topicIds?: string[] | undefined
  front?: string | undefined
  highlightId?: string | undefined
}

export function NewCardDialog({
  request,
  onClose,
}: {
  request: NewCardRequest | null
  onClose: () => void
}) {
  const t = useT()
  const [canSubmit, setCanSubmit] = useState(false)
  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <ModalFrame
        title={t('newCard.title')}
        description={t('newCard.body')}
        width="sm:max-w-[720px]"
        phoneLayout="full"
        form="new-card"
        action={t('newCard.addShort')}
        canSubmit={canSubmit}
        onCancel={onClose}
      >
        {request && <NewCardForm request={request} onClose={onClose} onReady={setCanSubmit} />}
      </ModalFrame>
    </Dialog>
  )
}

function NewCardForm({
  request,
  onClose,
  onReady,
}: {
  request: NewCardRequest
  onClose: () => void
  onReady: (ready: boolean) => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const form = useRef<HTMLFormElement>(null)
  const decks = useDeckOptions()
  const lastDeck = useView('newCard.deck')
  const lastType = useView('newCard.noteType')
  const noteTypes = useQuery('noteType.list', undefined)
  const typeName = useNoteTypeName()
  const [deckId, setDeckId] = useState<string | null>(request.deckId ?? null)
  const [noteTypeId, setNoteTypeId] = useState(lastType)
  const [values, setValues] = useState<Record<string, string>>({})
  // Only the first note comes from the highlight; later ones (kept open) don't.
  const [source, setSource] = useState(request.highlightId)
  const [keepOpen, setKeepOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  // Bumped per added note so the editors start over.
  const [round, setRound] = useState(0)
  const noteType = useQuery('noteType.get', { noteTypeId })
  const firstField = noteType?.fields[0]?.name
  useEffect(() => {
    if (request.front && firstField) {
      setValues((current) => (firstField in current ? current : { [firstField]: request.front! }))
    }
  }, [request.front, firstField])
  const prefilled = useQueries(
    async (ask) => {
      if (!request.topicIds?.length) return []
      const byId = new Map((await ask('topic.paths.list')).map((topic) => [topic.id, topic.path]))
      return request.topicIds.flatMap((id) => byId.get(id) ?? [])
    },
    [JSON.stringify(request.topicIds ?? [])],
  )
  const [topics, setTopics] = useState<string[] | null>(null)
  const shownTopics = topics ?? prefilled ?? []

  useEffect(() => {
    if (deckId || !decks) return
    const last = decks.find((deck) => deck.id === lastDeck)
    setDeckId(last?.id ?? decks[0]?.id ?? null)
  }, [decks, deckId, lastDeck])
  useEffect(() => {
    if (noteTypes && !noteTypes.some((type) => type.id === noteTypeId)) setNoteTypeId('basic')
  }, [noteTypes, noteTypeId])

  const filled = Object.values(values).some((value) => value.trim() !== '')
  const ready = Boolean(deckId) && filled && !busy
  useEffect(() => onReady(ready), [ready, onReady])
  const submit = async () => {
    if (!deckId || !noteType || !filled || busy) return
    setBusy(true)
    try {
      const fields = Object.fromEntries(
        noteType.fields.map((field) => [field.name, values[field.name] ?? '']),
      )
      const { cardIds } = await bus.execute('note.create', {
        deckId,
        noteTypeId,
        fields,
        tags: shownTopics,
        ...(source ? { source: { highlightId: source } } : {}),
      })
      setSource(undefined)
      saveView('newCard.deck', deckId)
      saveView('newCard.noteType', noteTypeId)
      toast(t('newCard.added', { count: cardIds.length }))
      if (keepOpen) {
        setValues({})
        setRound((n) => n + 1)
      } else {
        onClose()
      }
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setBusy(false)
    }
  }
  useScreenKeys(
    'cardForm',
    {
      'note.create': () => void submit(),
      'ui.editor.preview.set': () => void bus.execute('ui.editor.preview.set').catch(console.error),
    },
    {},
    form,
  )

  return (
    <form
      ref={form}
      id="new-card"
      className="flex flex-col gap-[18px]"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="new-card-deck">
            {t('newCard.deck')}
            {deckId && deckId === lastDeck && (
              <span className="ms-1.5 normal-case text-ink-4">· {t('newCard.lastUsed')}</span>
            )}
          </FieldLabel>
          <DeckSelect
            id="new-card-deck"
            value={deckId}
            onChange={setDeckId}
            placeholder={decks?.length === 0 ? t('newCard.noDeck') : undefined}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="new-card-type">{t('newCard.noteType')}</FieldLabel>
          <Select
            value={noteTypeId}
            onValueChange={(id) => {
              setNoteTypeId(id)
              setValues({})
              setRound((n) => n + 1)
            }}
          >
            <SelectTrigger id="new-card-type" className="w-full">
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
      </div>
      {noteType?.fields.map((field, i) => (
        <MarkdownField
          key={`${round}:${noteTypeId}:${field.id}`}
          label={field.name}
          format={field.format}
          value={values[field.name] ?? ''}
          onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))}
          defaultMode={i === 0 ? 'write' : 'split'}
          autoFocus={i === 0}
          media
        />
      ))}
      <TopicsInput label={t('newCard.topics')} value={shownTopics} onChange={setTopics} />
      <DialogFooter className="hidden items-center gap-3 sm:flex sm:justify-start">
        <span className="text-[12px] text-ink-4">{t('editor.formats')}</span>
        <label className="ms-auto flex items-center gap-2 text-[13px] text-ink-2">
          <Checkbox checked={keepOpen} onCheckedChange={(on) => setKeepOpen(on === true)} />
          {t('newCard.keepOpen')}
        </label>
        <Button type="button" variant="ghost" onClick={onClose}>
          {t('dialog.cancel')}
        </Button>
        <Button type="submit" disabled={!deckId || !filled || busy}>
          {t('newCard.add')}
          <CommandKeys
            id="note.create"
            className="border-on-brand/30 bg-on-brand/15 text-on-brand"
          />
        </Button>
      </DialogFooter>
    </form>
  )
}
