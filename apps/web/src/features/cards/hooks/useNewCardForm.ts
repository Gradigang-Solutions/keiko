import { toast } from '@keiko/ui-web/components/sonner'
import { useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useBusy } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQueries } from '@/shared/hooks/read/useQueries'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { saveView } from '@/shared/lib/screen/views'
import { useView } from '@/shared/hooks/screen/useView'
import { useDeckOptions } from '@/features/decks'
import { useModalReady } from '@/shared/hooks/useModalReady'
import type { NewCardRequest } from '../components/NewCardDialog'

export function useNewCardForm(request: NewCardRequest, onClose: () => void) {
  const t = useT()
  const { bus } = useDevice()
  const decks = useDeckOptions()
  const lastDeck = useView('newCard.deck')
  const lastType = useView('newCard.noteType')
  const noteTypes = useQuery('noteType.list', undefined)
  const [chosenDeck, setChosenDeck] = useState<string | null>(request.deckId ?? null)
  const deckId =
    chosenDeck ?? decks?.find((deck) => deck.id === lastDeck)?.id ?? decks?.[0]?.id ?? null
  const [chosenType, setNoteTypeId] = useState(lastType)
  const known = !noteTypes || noteTypes.some((type) => type.id === chosenType)
  const noteTypeId = known ? chosenType : 'basic'
  const [typed, setValues] = useState<Record<string, string>>({})
  // Only the first note comes from the highlight; later ones (kept open) don't.
  const [first, setFirst] = useState(true)
  const [keepOpen, setKeepOpen] = useState(false)
  const [busy, during] = useBusy()
  // Bumped per added note so the editors start over.
  const [round, setRound] = useState(0)
  const noteType = useQuery('noteType.get', { noteTypeId })
  const firstField = noteType?.fields[0]?.name
  const values: Record<string, string> =
    first && request.front && firstField ? { [firstField]: request.front, ...typed } : typed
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
        ...(first && request.highlightId ? { source: { highlightId: request.highlightId } } : {}),
      })
      setFirst(false)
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
    setDeckId: (id: string | null) => {
      if (id) setChosenDeck(id)
    },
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
