import type { StoredMessage } from '@keiko/commands'
import { ArrowUp, Plus, Sparkle, Square } from 'lucide-react'
import type { ReactNode } from 'react'
import { CalloutButton } from '@/components/buttons/CalloutButton'
import { TextLink } from '@/components/buttons/TextLink'
import { OverlayPanel } from '@/components/sidePanel/OverlayPanel'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure, useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQueryOrNull } from '@/lib/read'
import { useChatDraft } from './draft'
import { useLiveAnswer } from './live'
import { Timeline } from './Messages'

function sourcesOf(messages: readonly StoredMessage[]): { id: string; title: string }[] {
  const found = new Map<string, string>()
  for (const { entry } of messages)
    if (entry.role === 'user')
      for (const part of entry.parts)
        if (part.type === 'toolResult' && !part.error && part.info?.material)
          found.set(part.info.material.id, part.info.material.title)
  return [...found].map(([id, title]) => ({ id, title }))
}

export function Explanation({
  chatId,
  empty,
}: {
  chatId: string
  empty?: { hint: string; action: string; onAction: () => void }
}) {
  const t = useT()
  const { bus } = useDevice()
  const run = useRun()
  const data = useQueryOrNull('ai.chat.get', { chatId })
  const live = useLiveAnswer(chatId)
  const [draft, setDraft] = useChatDraft(chatId)
  const running = live?.running ?? false
  const messages = data?.messages ?? []
  const fail = (error: unknown) => reportFailure(t, error)
  const ask = (text: string) =>
    run('ai.explanation.followUp', { chatId, text, messageId: crypto.randomUUID() })
  const send = () => {
    const text = draft.trim()
    if (!text || running) return
    setDraft('')
    ask(text)
  }
  const sources = sourcesOf(messages)
  const answered = messages.some((message) => message.entry.role === 'assistant')
  const sourceLinks = sources.length > 0 && (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-meta text-ink-4">
      {t('ask.sources')}
      {sources.map((source) => (
        <TextLink
          key={source.id}
          onClick={() => run('nav.material.open', { materialId: source.id })}
        >
          <span dir="auto">{source.title}</span>
        </TextLink>
      ))}
    </div>
  )
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      data-expanded={messages.length > 0 || running ? '' : undefined}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-5 pb-4">
        <div className="flex items-center gap-1.5 pe-8 text-ui text-ink-4">
          <Sparkle className="size-3.5 text-brand-text" />
          {t('ask.explainProvenance')}
        </div>
        {(messages.length > 0 || running) && (
          <Timeline
            messages={messages}
            live={live?.segments ?? []}
            running={running}
            lastAt={live?.lastAt ?? 0}
            compact
            afterFirstAnswer={sourceLinks}
            onContinue={() => run('ai.chat.continue', { chatId })}
          />
        )}
        {answered && !running && (
          <div className="flex flex-wrap gap-1.5">
            <Chip onClick={() => ask(t('ask.simplerPrompt'))}>{t('ask.simpler')}</Chip>
            <Chip onClick={() => ask(t('ask.analogyPrompt'))}>{t('ask.analogy')}</Chip>
            <Chip onClick={() => run('ai.card.propose', { chatId })}>
              <Plus className="size-3.5" />
              {t('ask.proposeCard')}
            </Chip>
          </div>
        )}
        {answered && (
          <TextLink
            tone="muted"
            icon="out"
            className="self-start"
            onClick={() =>
              void bus
                .execute('ai.chat.keep', { chatId })
                .then(() => bus.execute('nav.ai.open', { chatId }))
                .catch(fail)
            }
          >
            {t('ask.continueInAskAi')}
          </TextLink>
        )}
      </div>
      {messages.length === 0 && !running && empty && (
        <div className="p-3">
          <CalloutButton
            icon={<Sparkle />}
            title={empty.action}
            hint={empty.hint}
            onClick={empty.onAction}
          />
        </div>
      )}
      {(answered || running) && (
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
            {running ? (
              <button
                type="button"
                aria-label={t('ask.stop')}
                className="flex size-7 shrink-0 items-center justify-center rounded-md bg-ink-1 text-paper"
                onClick={() => run('ai.chat.stop', { chatId })}
              >
                <Square className="size-3 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                aria-label={t('ask.send')}
                disabled={!draft.trim()}
                className="flex size-7 shrink-0 items-center justify-center rounded-md bg-ink-1 text-paper disabled:opacity-30"
                onClick={send}
              >
                <ArrowUp className="size-4" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function Chip({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="flex h-7 items-center gap-1 rounded-md border border-line bg-surface px-2.5 text-ui text-ink-2 hover:border-ink-4/40"
      onClick={onClick}
    >
      {children}
    </button>
  )
}

export function ExplainPanel({
  phone,
  onClose,
  className,
  children,
}: {
  phone: boolean
  onClose: () => void
  className?: string
  children: ReactNode
}) {
  const t = useT()
  return (
    <OverlayPanel
      label={t('ask.explain')}
      closeLabel={t('ask.closeExplain')}
      phone={phone}
      onClose={onClose}
      className={className ?? ''}
      drawerClassName="has-[[data-expanded]]:h-[85dvh]"
    >
      {children}
    </OverlayPanel>
  )
}
