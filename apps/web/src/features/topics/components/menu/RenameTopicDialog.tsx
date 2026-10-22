import { normalizeTopicPath } from '@keiko/core'
import { Input } from '@keiko/ui-web/components/input'
import { useState } from 'react'
import { FormDialog } from '@/shared/ui/dialogs/FormDialog'
import { FormError } from '@/shared/ui/forms/FormError'
import { useT } from '@/shared/hooks/i18n/useT'
import { useTopicEdits } from '../../hooks/useTopicEdits'
import type { MenuTopic } from './TopicMenuItems'

export function RenameTopicDialog({
  topic,
  open,
  onClose,
}: {
  topic: MenuTopic
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const edits = useTopicEdits()
  const [text, setText] = useState(topic.path)
  const path = text.trim() ? normalizeTopicPath(text) : null
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onOpen={() => setText(topic.path)}
      title={t('topic.renameTitle')}
      description={t('topic.renameBody')}
      submitLabel={t('topic.renameAction')}
      submitDisabled={!path || path === topic.path}
      onSubmit={() => path && edits.rename(topic.id, path, onClose)}
    >
      <Input
        dir="auto"
        autoFocus
        className="font-mono text-ui"
        value={text}
        aria-invalid={text.trim() !== '' && path === null}
        onChange={(event) => setText(event.target.value)}
      />
      {text.trim() !== '' && path === null && <FormError>{t('newTopic.invalid')}</FormError>}
    </FormDialog>
  )
}
