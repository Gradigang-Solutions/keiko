import { useParams } from '@tanstack/react-router'
import { Page } from '@/components/page/Page'
import {
  AiUnavailable,
  ChatList,
  ChatsHeader,
  ChatsPanel,
  Conversation,
  PendingChangesLink,
  useChatRoute,
} from '@/features/ai'
import { usePhone } from '@/lib/screen/usePhone'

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
