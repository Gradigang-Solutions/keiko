import { colorsOf, type NoteType } from '@keiko/core'
import { useT } from '@/lib/i18n/useT'
import { DeckSelect } from '@/components/decks/DeckSelect'
import { FormField } from '@/components/forms/FormField'
import { MarkdownField } from '@/components/markdownField/MarkdownField'
import { NoteTypeSelect } from './NoteTypeSelect'
import { TopicsInput } from './TopicsInput'
import type { Draft } from './useCardDraft'

/** The note's type, fields and topics, and the card's deck. */
export function CardFields({
  noteType,
  draft,
  onEdit,
  onChangeType,
}: {
  noteType: NoteType
  draft: Draft
  onEdit: (change: (draft: Draft) => Draft) => void
  onChangeType: (noteTypeId: string) => void
}) {
  const t = useT()
  return (
    <>
      <FormField label={t('newCard.noteType')} htmlFor="editor-note-type">
        <NoteTypeSelect id="editor-note-type" value={noteType.id} onChange={onChangeType} />
      </FormField>
      {noteType.fields.map((field) => (
        <MarkdownField
          key={`${draft.cardId}:${field.id}`}
          label={field.name}
          format={field.format}
          value={draft.fields[field.name] ?? ''}
          onChange={(value) =>
            onEdit((d) => ({ ...d, fields: { ...d.fields, [field.name]: value } }))
          }
          defaultMode="split"
          media
          colors={colorsOf(noteType)}
        />
      ))}
      <TopicsInput
        label={t('editor.topics')}
        value={draft.tags}
        onChange={(tags) => onEdit((d) => ({ ...d, tags }))}
      />
      <FormField label={t('newCard.deck')} htmlFor="editor-deck">
        <DeckSelect
          id="editor-deck"
          value={draft.deckId}
          onChange={(deckId) => deckId && onEdit((d) => ({ ...d, deckId }))}
        />
      </FormField>
    </>
  )
}
