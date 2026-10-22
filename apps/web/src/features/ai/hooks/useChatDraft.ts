import { saveView } from '@/shared/lib/screen/views'
import { useView } from '@/shared/hooks/screen/useView'

export const NEW_CHAT_DRAFT = 'new'

export function useChatDraft(key: string): [string, (text: string) => void] {
  const drafts = useView('ai.drafts')
  const set = (text: string) => {
    const { [key]: _, ...others } = drafts
    saveView('ai.drafts', text ? { ...others, [key]: text } : others)
  }
  return [drafts[key] ?? '', set]
}
