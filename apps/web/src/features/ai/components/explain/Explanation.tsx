import type { StoredMessage } from '@keiko/commands'
import { Sparkle } from 'lucide-react'
import { CalloutButton } from '@/shared/ui/buttons/CalloutButton'
import { TextLink } from '@/shared/ui/buttons/TextLink'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { useLiveAnswer } from '../../hooks/useLiveAnswer'
import { Timeline } from '../timeline/Timeline'
import { FollowUpField } from './FollowUpField'
import { FollowUps } from './FollowUps'

const idle = { running: false, segments: [], lastAt: 0 }

export function Explanation({
  chatId,
  empty,
}: {
  chatId: string
  empty?: { hint: string; action: string; onAction: () => void }
}) {
  const t = useT()
  const run = useRun()
  const data = useQueryOrNull('ai.chat.get', { chatId })
  const live = useLiveAnswer(chatId)
  const { running, segments, lastAt } = live ?? idle
  const messages = data?.messages ?? []
  const ask = (text: string) =>
    run('ai.explanation.followUp', { chatId, text, messageId: crypto.randomUUID() })
  const started = messages.length > 0 || running
  const answered = messages.some((message) => message.entry.role === 'assistant')
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-expanded={started ? '' : undefined}>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-5 pb-4">
        <div className="flex items-center gap-1.5 pe-8 text-ui text-ink-4">
          <Sparkle className="size-3.5 text-brand-text" />
          {t('ask.explainProvenance')}
        </div>
        {started && (
          <Timeline
            messages={messages}
            live={segments}
            running={running}
            lastAt={lastAt}
            compact
            afterFirstAnswer={<Sources messages={messages} />}
            onContinue={() => run('ai.chat.continue', { chatId })}
          />
        )}
        {answered && !running && <FollowUps chatId={chatId} onAsk={ask} />}
        {answered && <KeepChat chatId={chatId} />}
      </div>
      {!started && empty && (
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

function KeepChat({ chatId }: { chatId: string }) {
  const t = useT()
  const { bus } = useDevice()
  return (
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
  )
}

function Sources({ messages }: { messages: readonly StoredMessage[] }) {
  const t = useT()
  const run = useRun()
  const sources = sourcesOf(messages)
  if (sources.length === 0) return null
  return (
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
