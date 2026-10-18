import { saveView, useView } from '@/lib/views'

/** Where a new chat's message waits: it isn't a chat yet, and the next new chat takes it up. */
export const NEW_CHAT_DRAFT = 'new'

/**
 * What's typed in a chat and not sent yet (`key`: the chat's id, or `NEW_CHAT_DRAFT`), kept on
 * the device as it's typed: a tab closed, the browser quitting or crashing doesn't lose it.
 */
export function useChatDraft(key: string): [string, (text: string) => void] {
  const drafts = useView('ai.drafts')
  const set = (text: string) => {
    const { [key]: _, ...others } = drafts
    saveView('ai.drafts', text ? { ...others, [key]: text } : others)
  }
  return [drafts[key] ?? '', set]
}
