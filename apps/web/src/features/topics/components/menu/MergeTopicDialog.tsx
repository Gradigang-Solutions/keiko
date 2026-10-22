import { isWithinTopic } from '@keiko/core'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { useState } from 'react'
import { FormDialog } from '@/shared/ui/dialogs/FormDialog'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useTopicEdits } from '../../hooks/useTopicEdits'
import type { MenuTopic } from './TopicMenuItems'

export function MergeTopicDialog({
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
  const topics = useQuery('topic.list', open ? { sort: 'name' } : null)
  const [target, setTarget] = useState<string | null>(null)
  const targets = (topics ?? []).filter((other) => !isWithinTopic(other.path, topic.path))
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onOpen={() => setTarget(null)}
      title={t('topic.mergeTitle', { topic: topic.path })}
      description={t('topic.mergeBody')}
      submitLabel={t('topic.mergeAction')}
      submitDisabled={target === null}
      onSubmit={() => target && edits.merge(topic.id, target, onClose)}
    >
      <Select value={target ?? ''} onValueChange={setTarget}>
        <SelectTrigger className="w-full font-mono text-ui">
          <SelectValue placeholder={t('topic.mergeChoose')} />
        </SelectTrigger>
        <SelectContent>
          {targets.map((other) => (
            <SelectItem key={other.id} value={other.id}>
              <span dir="auto" className="font-mono text-ui">
                {other.path}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FormDialog>
  )
}
