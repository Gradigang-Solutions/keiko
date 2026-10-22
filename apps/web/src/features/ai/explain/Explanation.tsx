import type { StoredMessage } from '@keiko/commands'
import { Sparkle } from 'lucide-react'
import { CalloutButton } from '@/components/buttons/CalloutButton'
import { TextLink } from '@/components/buttons/TextLink'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure, useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQueryOrNull } from '@/lib/read/useQuery'
import { useLiveAnswer } from '../chat/useLiveAnswer'
import { Timeline } from '../timeline/Timeline'
import { FollowUpField } from './FollowUpField'
import { FollowUps } from './FollowUps'

/** An explanation: its answer and sources, follow-ups, and a way on to the chat. */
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
  const running = live?.running ?? false
  const messages = data?.messages ?? []
  const ask = (text: string) =>
    run('ai.explanation.followUp', { chatId, text, messageId: crypto.randomUUID() })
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
        {answered && !running && <FollowUps chatId={chatId} onAsk={ask} />}
        {answered && (
          <TextLink
            tone="muted"
            icon="out"
            className="self-start"
            onClick={() =>
              void bus
                .execute('ai.chat.keep', { chatId })
                .then(() => bus.execute('nav.ai.open', { chatId }))
                .catch((error: unknown) => reportFailure(t, error))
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
        <FollowUpField chatId={chatId} answered={answered} running={running} onAsk={ask} />
      )}
    </div>
  )
}

function sourcesOf(messages: readonly StoredMessage[]): { id: string; title: string }[] {
  const found = new Map<string, string>()
  for (const { entry } of messages)
    if (entry.role === 'user')
      for (const part of entry.parts)
        if (part.type === 'toolResult' && !part.error && part.info?.material)
          found.set(part.info.material.id, part.info.material.title)
  return [...found].map(([id, title]) => ({ id, title }))
}
