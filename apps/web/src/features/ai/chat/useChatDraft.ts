import { saveView, useView } from '@/lib/screen/views'

export const NEW_CHAT_DRAFT = 'new'

/** The unsent text, per chat. */
export function useChatDraft(key: string): [string, (text: string) => void] {
  const drafts = useView('ai.drafts')
  const set = (text: string) => {
    const { [key]: _, ...others } = drafts
    saveView('ai.drafts', text ? { ...others, [key]: text } : others)
  }
  return [drafts[key] ?? '', set]
}
