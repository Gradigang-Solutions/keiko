import { useParams } from '@tanstack/react-router'
import { Page } from '@/shared/ui/page/Page'
import { AiUnavailable } from './components/AiUnavailable'
import { ChatList } from './components/chats/ChatList'
import { ChatsHeader } from './components/chats/ChatsHeader'
import { ChatsPanel } from './components/chats/ChatsPanel'
import { Conversation } from './components/Conversation'
import { PendingChangesLink } from './components/PendingChangesLink'
import { useChatRoute } from './hooks/useChatRoute'
import { usePhone } from '@/shared/hooks/usePhone'

export function ChatPage() {
  const { chatId } = useParams({ strict: false }) as { chatId?: string }
  const phone = usePhone()
  const route = useChatRoute(chatId)
  if (route.status === 'waiting') return null
  if (route.status === 'off') return <AiUnavailable screen />
  if (phone && !chatId)
    return (
      <Page layout="phone" gap="tight" top="bar" bottom="roomy">
        <ChatsHeader />
        <PendingChangesLink />
        <ChatList currentId={null} />
      </Page>
    )
  return (
    <div className="flex min-h-0 flex-1">
      {!phone && <ChatsPanel currentId={chatId ?? null} />}
      <Conversation key={route.chatId} chatId={route.chatId} isNew={route.isNew} />
    </div>
  )
}
