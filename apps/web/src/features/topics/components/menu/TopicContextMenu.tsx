import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@keiko/ui-web/components/context-menu'
import { useState, type ReactNode } from 'react'
import { TopicDialogs } from './TopicDialogs'
import { TopicMenuItems, type MenuTopic, type OpenDialog } from './TopicMenuItems'

export function TopicContextMenu({ topic, children }: { topic: MenuTopic; children: ReactNode }) {
  const [open, setOpen] = useState<OpenDialog>(null)
  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
        <ContextMenuContent title={topic.path}>
          <TopicMenuItems
            topic={topic}
            Item={ContextMenuItem}
            Separator={ContextMenuSeparator}
            onOpen={setOpen}
          />
        </ContextMenuContent>
      </ContextMenu>
      <TopicDialogs topic={topic} open={open} onClose={() => setOpen(null)} />
    </>
  )
}
