import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@keiko/ui-web/components/drawer'
import { Hash } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@/components/buttons/IconButton'
import { useT } from '@/lib/i18n/useT'
import { TopicTree } from './TopicTree'

/** On phone: a button that shows the topic tree in a drawer. */
export function TopicTreeButton({ currentId }: { currentId: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <IconButton
        label={t('topic.showTree')}
        shape="round"
        tone="normal"
        onClick={() => setOpen(true)}
      >
        <Hash className="size-4.5" />
      </IconButton>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>{t('screen.topics')}</DrawerTitle>
            <DrawerDescription className="sr-only">{t('topic.showTree')}</DrawerDescription>
          </DrawerHeader>
          <div className="min-h-0 overflow-y-auto px-4 pb-2">
            <TopicTree currentId={currentId} onOpen={() => setOpen(false)} />
          </div>
        </DrawerContent>
      </Drawer>
    </>
  )
}
