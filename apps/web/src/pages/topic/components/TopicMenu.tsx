import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { MoreHorizontal } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { useT } from '@/shared/hooks/i18n/useT'
import { TopicDialogs } from '@/features/topics'
import { TopicMenuItems, type MenuTopic, type OpenDialog } from '@/features/topics'

export function TopicMenu({ topic }: { topic: MenuTopic }) {
  const t = useT()
  const [open, setOpen] = useState<OpenDialog>(null)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label={t('topic.actions')} size="sm">
            <MoreHorizontal />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <TopicMenuItems
            topic={topic}
            Item={DropdownMenuItem}
            Separator={DropdownMenuSeparator}
            onOpen={setOpen}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      <TopicDialogs topic={topic} open={open} onClose={() => setOpen(null)} />
    </>
  )
}
