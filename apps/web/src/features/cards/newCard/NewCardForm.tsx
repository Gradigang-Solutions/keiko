import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { useRef } from 'react'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useScreenKeys } from '@/lib/keys/useScreenKeys'
import { CommandKeys } from '@/components/controls/CommandKeys'
import { DeckSelect } from '@/components/decks/DeckSelect'
import { ModalFooter } from '@/components/dialogs/modal/ModalFooter'
import { ModalForm } from '@/components/dialogs/modal/ModalForm'
import { FormField } from '@/components/forms/FormField'
import { MarkdownField } from '@/components/markdownField/MarkdownField'
import { NoteTypeSelect } from '../editor/NoteTypeSelect'
import { TopicsInput } from '../editor/TopicsInput'
import type { NewCardRequest } from './NewCardDialog'
import { useNewCardForm } from './useNewCardForm'

/** Deck, note type, fields and topics of a new note, and whether to keep the form open. */
export function NewCardForm({
  request,
  onClose,
}: {
  request: NewCardRequest
  onClose: () => void
}) {
  const t = useT()
  const run = useRun()
  const form = useRef<HTMLFormElement>(null)
  const draft = useNewCardForm(request, onClose)
  const { deckId, noteTypeId, noteType, round } = draft
  useScreenKeys(
    'cardForm',
    {
      'note.create': () => void draft.submit(),
      'ui.editor.preview.set': () => run('ui.editor.preview.set'),
    },
    {},
    form,
  )

  return (
    <ModalForm formRef={form} id="new-card" onSubmit={() => void draft.submit()}>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          htmlFor="new-card-deck"
          label={t('newCard.deck')}
          hint={deckId && deckId === draft.lastDeck ? t('newCard.lastUsed') : null}
        >
          <DeckSelect
            id="new-card-deck"
            value={deckId}
            onChange={draft.setDeckId}
            placeholder={draft.decks?.length === 0 ? t('newCard.noDeck') : undefined}
          />
        </FormField>
        <FormField htmlFor="new-card-type" label={t('newCard.noteType')}>
          <NoteTypeSelect id="new-card-type" value={noteTypeId} onChange={draft.setNoteType} />
        </FormField>
      </div>
      {noteType?.fields.map((field, i) => (
        <MarkdownField
          key={`${round}:${noteTypeId}:${field.id}`}
          label={field.name}
          format={field.format}
          value={draft.values[field.name] ?? ''}
          onChange={(value) => draft.setValue(field.name, value)}
          defaultMode={i === 0 ? 'write' : 'split'}
          autoFocus={i === 0}
          media
        />
      ))}
      <TopicsInput label={t('newCard.topics')} value={draft.topics} onChange={draft.setTopics} />
      <ModalFooter
        note={t('editor.formats')}
        option={
          <label className="flex items-center gap-2 text-ui text-ink-2">
            <Checkbox
              checked={draft.keepOpen}
              onCheckedChange={(on) => draft.setKeepOpen(on === true)}
            />
            {t('newCard.keepOpen')}
          </label>
        }
        onCancel={onClose}
      >
        <Button type="submit" disabled={!draft.ready}>
          {t('newCard.add')}
          <CommandKeys id="note.create" tone="onBrand" />
        </Button>
      </ModalFooter>
    </ModalForm>
  )
}
