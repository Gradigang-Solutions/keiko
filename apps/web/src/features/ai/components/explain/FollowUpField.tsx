import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { composing } from '@/shared/lib/composing'
import { useChatDraft } from '../../hooks/useChatDraft'
import { SendButton } from '../SendButton'

export function FollowUpField({
  chatId,
  answered,
  running,
  onAsk,
}: {
  chatId: string
  answered: boolean
  running: boolean
  onAsk: (text: string) => void
}) {
  const t = useT()
  const run = useRun()
  const [draft, setDraft] = useChatDraft(chatId)
  const send = () => {
    const text = draft.trim()
    if (!text || running) return
    setDraft('')
    onAsk(text)
  }
  return (
    <div className="border-t border-line-soft p-3">
      <div className="flex items-end gap-2 rounded-lg border border-line bg-surface p-1.5 focus-within:border-ink-4/50">
        <textarea
          dir="auto"
          rows={1}
          value={draft}
          disabled={!answered}
          placeholder={t('ask.followUpPlaceholder')}
          aria-label={t('ask.followUpPlaceholder')}
          className="field-sizing-content max-h-32 min-h-8 flex-1 resize-none bg-transparent px-1.5 py-1 text-body outline-none placeholder:text-ink-4"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (composing(event)) return
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              send()
            }
          }}
        />
        <SendButton
          running={running}
          disabled={!draft.trim()}
          className="shrink-0"
          onSend={send}
          onStop={() => run('ai.chat.stop', { chatId })}
        />
      </div>
    </div>
  )
}
