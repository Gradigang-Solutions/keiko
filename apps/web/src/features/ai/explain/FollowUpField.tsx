import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useChatDraft } from '../chat/useChatDraft'
import { SendButton } from '../composer/SendButton'

/** Ask a follow-up to an explanation, or stop its answer. */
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
