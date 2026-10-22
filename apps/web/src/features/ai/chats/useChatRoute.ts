import { useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { usePhone } from '@/lib/screen/usePhone'
import { useQuery } from '@/lib/read/useQuery'
import { useSettingValue } from '@/lib/read/useSettingValue'
import { useView } from '@/lib/screen/views'
import { NEW_CHAT_DRAFT } from '../chat/useChatDraft'

const newChatId = () => crypto.randomUUID()

export type ChatRoute =
  { status: 'waiting' } | { status: 'off' } | { status: 'ready'; chatId: string; isNew: boolean }

/** Which chat the AI screen shows: the one in the address, the last one, or a new one. */
export function useChatRoute(chatId: string | undefined): ChatRoute {
  const phone = usePhone()
  const [draftId, setDraftId] = useState(newChatId)
  useEffect(() => {
    if (!chatId) setDraftId(newChatId())
  }, [chatId])
  const lastChat = useView('ai.lastChat')
  // Read as the screen opens, not as it's typed: emptying the message mustn't switch to the last
  // chat, unmounting the composer.
  const newDraft = Boolean(useView('ai.drafts')[NEW_CHAT_DRAFT])
  const [opened, setOpened] = useState({ chatId, newDraft })
  if (opened.chatId !== chatId) setOpened({ chatId, newDraft })
  const reopen = !chatId && !phone && lastChat !== null && !opened.newDraft
  const chats = useQuery('ai.chat.list', reopen ? undefined : null)
  const navigate = useNavigate()
  const reopening = reopen && chats?.some((chat) => chat.id === lastChat) === true
  useEffect(() => {
    if (reopening && lastChat)
      void navigate({ to: '/ai/$chatId', params: { chatId: lastChat }, replace: true })
  }, [reopening, lastChat, navigate])
  const enabled = useSettingValue('ai.enabled')
  // Nothing drawn while it looks for the last chat, so a new one doesn't flash first.
  if (enabled !== false && reopen && (chats === undefined || reopening))
    return { status: 'waiting' }
  if (enabled === false) return { status: 'off' }
  return { status: 'ready', chatId: chatId ?? draftId, isNew: !chatId }
}
