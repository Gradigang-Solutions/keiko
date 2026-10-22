import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect, useState } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { useBusy } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQueries } from '@/lib/read/useQueries'
import { useQuery } from '@/lib/read/useQuery'
import { saveView, useView } from '@/lib/screen/views'
import { useDeckOptions } from '@/components/decks/useDeckOptions'
import { useModalReady } from '@/components/dialogs/modal/useModalReady'
import type { NewCardRequest } from './NewCardDialog'

/** The form's values, starting from the request and the deck and type used last; and its submit. */
export function useNewCardForm(request: NewCardRequest, onClose: () => void) {
  const t = useT()
  const { bus } = useDevice()
  const decks = useDeckOptions()
  const lastDeck = useView('newCard.deck')
  const lastType = useView('newCard.noteType')
  const noteTypes = useQuery('noteType.list', undefined)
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

  return {
    decks,
    lastDeck,
    deckId,
    setDeckId,
    noteTypeId,
    setNoteType: (id: string) => {
      setNoteTypeId(id)
      setValues({})
      setRound((n) => n + 1)
    },
    noteType,
    values,
    setValue: (name: string, value: string) =>
      setValues((current) => ({ ...current, [name]: value })),
    round,
    topics: shownTopics,
    setTopics,
    keepOpen,
    setKeepOpen,
    ready,
    submit,
  }
}
