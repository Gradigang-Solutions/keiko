import { SidePanel } from '@/components/sidePanel/SidePanel'
import { useUiAction } from '@/lib/device/uiActions'
import { useT } from '@/lib/i18n/useT'
import { saveView, useView } from '@/lib/screen/views'
import { ChatList } from './ChatList'

/** The chat list as a side panel beside the conversation. */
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
