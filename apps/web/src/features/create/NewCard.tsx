import { CommandKeys } from '@/components/CommandKeys'
import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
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
import { TopicsInput } from '@/features/editor'
import { MarkdownField } from '@/components/markdownField/MarkdownField'
import { useBusy, useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQueries, useQuery } from '@/lib/read'
import { useScreenKeys } from '@/lib/shortcuts'
import { saveView, useView } from '@/lib/views'
import { DeckSelect, useDeckOptions } from '@/components/DeckSelect'
import { ModalFrame } from '@/components/ModalFrame'
import { ModalFooter } from '@/components/dialogs/modal/ModalFooter'
import { ModalForm } from '@/components/dialogs/modal/ModalForm'
import { FormField } from '@/components/forms/FormField'
import { useNoteTypeName } from '@/lib/noteTypes'
import { useModalReady } from '@/components/dialogs/modal/useModalReady'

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
  return (
    <ModalFrame
      open={request !== null}
      title={t('newCard.title')}
      description={t('newCard.body')}
      width="sm:max-w-[720px]"
      phoneLayout="full"
      form="new-card"
      action={t('newCard.addShort')}
      onCancel={onClose}
    >
      {request && <NewCardForm request={request} onClose={onClose} />}
    </ModalFrame>
  )
}

function NewCardForm({ request, onClose }: { request: NewCardRequest; onClose: () => void }) {
  const t = useT()
  const { bus } = useDevice()
  const run = useRun()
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
  const [busy, during] = useBusy()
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
  useModalReady(ready)
  const submit = () => {
    if (!deckId || !noteType || !filled || busy) return
    return during(async () => {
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
    })
  }
  useScreenKeys(
    'cardForm',
    {
      'note.create': () => void submit(),
      'ui.editor.preview.set': () => run('ui.editor.preview.set'),
    },
    {},
    form,
  )

  return (
    <ModalForm formRef={form} id="new-card" onSubmit={() => void submit()}>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          htmlFor="new-card-deck"
          label={t('newCard.deck')}
          hint={deckId && deckId === lastDeck ? t('newCard.lastUsed') : null}
        >
          <DeckSelect
            id="new-card-deck"
            value={deckId}
            onChange={setDeckId}
            placeholder={decks?.length === 0 ? t('newCard.noDeck') : undefined}
          />
        </FormField>
        <FormField htmlFor="new-card-type" label={t('newCard.noteType')}>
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
        </FormField>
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
      <ModalFooter
        note={t('editor.formats')}
        option={
          <label className="flex items-center gap-2 text-ui text-ink-2">
            <Checkbox checked={keepOpen} onCheckedChange={(on) => setKeepOpen(on === true)} />
            {t('newCard.keepOpen')}
          </label>
        }
        onCancel={onClose}
      >
        <Button type="submit" disabled={!deckId || !filled || busy}>
          {t('newCard.add')}
          <CommandKeys id="note.create" tone="onBrand" />
        </Button>
      </ModalFooter>
    </ModalForm>
  )
}
