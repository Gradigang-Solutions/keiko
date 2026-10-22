import { DeleteTopicDialog } from './DeleteTopicDialog'
import { MergeTopicDialog } from './MergeTopicDialog'
import { RenameTopicDialog } from './RenameTopicDialog'
import type { MenuTopic, OpenDialog } from './TopicMenuItems'

export function TopicDialogs({
  topic,
  open,
  onClose,
}: {
  topic: MenuTopic
  open: OpenDialog
  onClose: () => void
}) {
  return (
    <>
      <RenameTopicDialog topic={topic} open={open === 'rename'} onClose={onClose} />
      <MergeTopicDialog topic={topic} open={open === 'merge'} onClose={onClose} />
      <DeleteTopicDialog topic={topic} open={open === 'delete'} onClose={onClose} />
    </>
  )
}
