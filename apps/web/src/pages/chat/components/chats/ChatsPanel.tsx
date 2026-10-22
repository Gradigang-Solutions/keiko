import { SidePanel } from '@/shared/ui/sidePanel/SidePanel'
import { useUiAction } from '@/shared/hooks/device/useUiAction'
import { useT } from '@/shared/hooks/i18n/useT'
import { saveView } from '@/shared/lib/screen/views'
import { useView } from '@/shared/hooks/screen/useView'
import { ChatList } from './ChatList'

export function ChatsPanel({ currentId }: { currentId: string | null }) {
  const t = useT()
  const open = useView('ai.chatList')
  const width = useView('ai.chatListWidth')
  useUiAction('sidePanel.set', ({ open: next }) => saveView('ai.chatList', next ?? !open))
  return (
    <SidePanel
      open={open}
      width={width}
      title={t('screen.ai')}
      toggleLabel={t('ask.showChats')}
      resizeLabel={t('ask.resizeChats')}
      onResize={(next) => saveView('ai.chatListWidth', next)}
    >
      <ChatList currentId={currentId} />
    </SidePanel>
  )
}
