import { topicName } from '@keiko/core'
import { Input } from '@keiko/ui-web/components/input'
import { useId, useState } from 'react'
import { FormDialog } from '@/components/dialogs/FormDialog'
import { FormField } from '@/components/forms/FormField'
import { useT } from '@/lib/i18n/useT'
import type { Topic } from '../useTopic'
import { useTopicEdits } from '../useTopicEdits'

/** Edits the display title and description; an empty one clears it. */
export function EditTopicDialog({
  topic,
  open,
  onClose,
}: {
  topic: Topic
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const edits = useTopicEdits()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const titleId = useId()
  const descriptionId = useId()
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onOpen={() => {
        setTitle(topic.title ?? '')
        setDescription(topic.description ?? '')
      }}
      title={t('topic.editDetails')}
      submitLabel={t('editor.save')}
      onSubmit={() => edits.update(topic.id, { title, description }, onClose)}
    >
      <FormField label={t('newTopic.displayTitle')} htmlFor={titleId}>
        <Input
          id={titleId}
          dir="auto"
          className="font-serif text-reading text-ink-1"
          value={title}
          placeholder={topicName(topic.path)}
          onChange={(event) => setTitle(event.target.value)}
        />
      </FormField>
      <FormField label={t('topic.description')} htmlFor={descriptionId}>
        <textarea
          id={descriptionId}
          dir="auto"
          rows={3}
          className="rounded-md border border-line bg-surface px-3 py-2 text-body text-ink-1 outline-none focus:border-brand/60"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </FormField>
    </FormDialog>
  )
}
