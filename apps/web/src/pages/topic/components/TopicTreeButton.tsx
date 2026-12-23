import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@keiko/ui-web/components/drawer'
import { Hash } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { useT } from '@/shared/hooks/i18n/useT'
import { TopicTree } from '@/features/topics'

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
        <DrawerContent data-holds="nothing">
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
