import type { ComponentType, ReactNode } from 'react'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'

export interface MenuTopic {
  id: string
  path: string
  pinned: boolean
}

export type OpenDialog = 'rename' | 'merge' | 'delete' | null

type ItemProps = { onSelect: () => void; className?: string; children: ReactNode }

/** The items the … menu and the right-click menu share, drawn with either menu's parts. */
export function TopicMenuItems({
  topic,
  Item,
  Separator,
  onOpen,
}: {
  topic: MenuTopic
  Item: ComponentType<ItemProps>
  Separator: ComponentType
  onOpen: (open: OpenDialog) => void
}) {
  const t = useT()
  const run = useRun()
  return (
    <>
      <Item onSelect={() => onOpen('rename')}>{t('topic.rename')}</Item>
      <Item onSelect={() => onOpen('merge')}>{t('topic.merge')}</Item>
      <Item onSelect={() => run(topic.pinned ? 'topic.unpin' : 'topic.pin', { topicId: topic.id })}>
        {topic.pinned ? t('topic.unpin') : t('topic.pin')}
      </Item>
      <Separator />
      <Item className="text-red" onSelect={() => onOpen('delete')}>
        {t('topic.delete')}
      </Item>
    </>
  )
}
