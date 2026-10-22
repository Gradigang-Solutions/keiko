import { colorsOf, type NoteType } from '@keiko/core'
import { useT } from '@/shared/hooks/i18n/useT'
import { DeckSelect } from '@/shared/ui/DeckSelect'
import { FormField } from '@/shared/ui/forms/FormField'
import { MarkdownField } from '@/shared/ui/markdownField/MarkdownField'
import { NoteTypeSelect } from './NoteTypeSelect'
import { TopicsInput } from './TopicsInput'
import type { Draft } from '../../hooks/useCardDraft'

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
