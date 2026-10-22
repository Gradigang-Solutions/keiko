import { useEffect, useMemo, useRef, useState } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQueryOrNull } from '@/lib/read/useQuery'

export interface Draft {
  cardId: string
  noteId: string
  fields: Record<string, string>
  tags: string[]
  deckId: string
}

/** The store keeps tags sorted, the editor in the order they were added. */
const sameTags = (a: readonly string[], b: readonly string[]) =>
  JSON.stringify(a.toSorted()) === JSON.stringify(b.toSorted())

/** An empty field the note doesn't have isn't an edit. */
const editedFields = (edit: Draft, base: Draft) =>
  Object.fromEntries(
    Object.entries(edit.fields).filter(([name, value]) => (base.fields[name] ?? '') !== value),
  )

const sameDraft = (a: Draft, b: Draft) =>
  a.deckId === b.deckId &&
  Object.keys(editedFields(a, b)).length === 0 &&
  Object.keys(editedFields(b, a)).length === 0 &&
  sameTags(a.tags, b.tags)

/** The card's note being edited: saved on Save, and when the editor leaves the card. */
export function useCardDraft(cardId: string) {
  const t = useT()
  const { bus } = useDevice()
  const card = useQueryOrNull('card.get', { cardId })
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

  const save = async (edit: Draft, base: Draft) => {
    const fields = editedFields(edit, base)
    await bus.execute('card.update', {
      cardId: edit.cardId,
      ...(Object.keys(fields).length > 0 ? { fields } : {}),
      ...(sameTags(edit.tags, base.tags) ? {} : { tags: edit.tags }),
      ...(edit.deckId === base.deckId ? {} : { deckId: edit.deckId }),
    })
  }

  // Kept by an effect, not during render: React runs every cleanup before new effects, so the
  // cleanup for the card being left still sees its own changes.
  const pending = useRef<{ edit: Draft; base: Draft } | null>(null)
  const pendingNow = dirty && draft && saved ? { edit: draft, base: saved } : null
  useEffect(() => {
    pending.current = pendingNow
  })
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

  return {
    card,
    current,
    dirty,
    saveNow: async () => {
      if (!pendingNow) return
      const { edit, base } = pendingNow
      try {
        // Cleared now, the fields would show the old note until the store matches.
        await save(edit, base)
      } catch (error) {
        reportFailure(t, error)
      }
    },
    edit: (change: (draft: Draft) => Draft) => {
      if (current) setDraft(change(current))
    },
    discard: () => setDraft(null),
    /** Drops the changes without saving them on leaving. */
    cancel: () => {
      setDraft(null)
      pending.current = null
    },
  }
}
