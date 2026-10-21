import { cn } from 'cn'
import { ArrowUp, ArrowUpRight, ChevronRight, Plus, Sparkle, Square, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQueryOrNull } from '@/lib/read'
import { useChatDraft } from './draft'
import { useLiveAnswer } from './live'
import { Timeline, type StoredMessage } from './Messages'

/**
 * The material an explanation read (results that were material, `info.material`): what it's
 * grounded in. An explanation kept before results said so names the `topic.material.get` calls'
 * titles, read from their results.
 */
function sourcesOf(messages: readonly StoredMessage[]): { id: string; title: string }[] {
  const asked = new Map<string, string>()
  const found = new Map<string, string>()
  for (const { entry } of messages) {
    if (entry.role === 'assistant')
      for (const part of entry.parts)
        if (part.type === 'toolCall' && part.name === 'topic_material_get') {
          const materialId = (part.input as { materialId?: unknown } | null)?.materialId
          if (typeof materialId === 'string') asked.set(part.id, materialId)
        }
    if (entry.role === 'user')
      for (const part of entry.parts) {
        if (part.type !== 'toolResult' || part.error) continue
        if (part.info) {
          if (part.info.material) found.set(part.info.material.id, part.info.material.title)
          continue
        }
        if (!asked.has(part.id)) continue
        try {
          const title = (JSON.parse(part.content) as { title?: unknown }).title
          if (typeof title === 'string') found.set(asked.get(part.id)!, title)
        } catch {
          // A result cut short: no title to show.
        }
      }
  }
  return [...found].map(([id, title]) => ({ id, title }))
}

/**
 * An explanation (02 §5.1, 04b): what it's grounded in, the explanation with its memory hook,
 * the sources it read, the follow-ups, Simpler · Give an analogy · + Propose a card, and a
 * question of the user's own. `empty` is what it offers while it has nothing yet (a card not
 * explained): the button that asks, saying what the AI will do, where the input then shows.
 */
export function Explanation({
  chatId,
  empty,
}: {
  chatId: string
  empty?: { hint: string; action: string; onAction: () => void }
}) {
  const t = useT()
  const { bus } = useDevice()
  const data = useQueryOrNull('ai.chat.get', { chatId })
  const live = useLiveAnswer(chatId)
  const [draft, setDraft] = useChatDraft(chatId)
  const running = live?.running ?? false
  const messages = data?.messages ?? []
  const fail = (error: unknown) => reportFailure(t, error)
  const ask = (text: string) =>
    void bus
      .execute('ai.explanation.followUp', { chatId, text, messageId: crypto.randomUUID() })
      .catch(fail)
  const send = () => {
    const text = draft.trim()
    if (!text || running) return
    setDraft('')
    ask(text)
  }
  const sources = sourcesOf(messages)
  const answered = messages.some((message) => message.entry.role === 'assistant')
  const sourceLinks = sources.length > 0 && (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[12px] text-ink-4">
      {t('ask.sources')}
      {sources.map((source) => (
        <button
          key={source.id}
          type="button"
          dir="auto"
          className="text-[12.5px] text-brand-text hover:underline"
          onClick={() =>
            void bus.execute('nav.material.open', { materialId: source.id }).catch(fail)
          }
        >
          {source.title}
        </button>
      ))}
    </div>
  )
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      // Asked, it takes a phone's sheet to its full height; until then the sheet fits the offer.
      data-expanded={messages.length > 0 || running ? '' : undefined}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-5 pb-4">
        <div className="flex items-center gap-1.5 pe-8 text-[12.5px] text-ink-4">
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
            onContinue={() => void bus.execute('ai.chat.continue', { chatId }).catch(fail)}
          />
        )}
        {answered && !running && (
          <div className="flex flex-wrap gap-1.5">
            <Chip onClick={() => ask(t('ask.simplerPrompt'))}>{t('ask.simpler')}</Chip>
            <Chip onClick={() => ask(t('ask.analogyPrompt'))}>{t('ask.analogy')}</Chip>
            <Chip onClick={() => void bus.execute('ai.card.propose', { chatId }).catch(fail)}>
              <Plus className="size-3.5" />
              {t('ask.proposeCard')}
            </Chip>
          </div>
        )}
        {answered && (
          <button
            type="button"
            className="flex items-center gap-1 self-start text-[12.5px] text-ink-4 hover:text-ink-1"
            onClick={() =>
              void bus
                .execute('ai.chat.keep', { chatId })
                .then(() => bus.execute('nav.ai.open', { chatId }))
                .catch(fail)
            }
          >
            {t('ask.continueInAskAi')}
            <ArrowUpRight className="size-3.5 rtl:-scale-x-100" />
          </button>
        )}
      </div>
      {messages.length === 0 && !running && empty && (
        <div className="p-3">
          <button
            type="button"
            className="flex w-full items-center gap-3.5 rounded-xl border border-brand/30 bg-brand-soft px-4 py-3.5 text-start hover:border-brand/50"
            onClick={empty.onAction}
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand text-on-brand">
              <Sparkle className="size-4" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[14.5px] font-semibold text-ink-1">{empty.action}</span>
              <span className="text-[13px] text-ink-3">{empty.hint}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-brand-text rtl:-scale-x-100" />
          </button>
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
              className="field-sizing-content max-h-32 min-h-8 flex-1 resize-none bg-transparent px-1.5 py-1 text-[14px] outline-none placeholder:text-ink-4"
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
                onClick={() => void bus.execute('ai.chat.stop', { chatId }).catch(fail)}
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
      className="flex h-7 items-center gap-1 rounded-md border border-line bg-surface px-2.5 text-[12.5px] text-ink-2 hover:border-ink-4/40"
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/**
 * The panel an explanation shows in: over the screen's end on wide screens, never moving what's
 * under it; a sheet over the dimmed screen on a phone, as small as the Material sheet until an
 * explanation is asked for, then 80% of the screen.
 */
export function ExplainPanel({
  phone,
  onClose,
  className,
  children,
}: {
  phone: boolean
  onClose: () => void
  /** Where it sits on a wide screen (its top, under the screen's bar). */
  className?: string
  children: ReactNode
}) {
  const t = useT()
  const close = (
    <button
      type="button"
      aria-label={t('ask.closeExplain')}
      onClick={onClose}
      className="absolute end-3 top-3 z-10 flex size-8 items-center justify-center rounded-full text-ink-3 hover:bg-pane"
    >
      <X className="size-4" />
    </button>
  )
  if (phone)
    return (
      <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/30" onClick={onClose}>
        <section
          aria-label={t('ask.explain')}
          className="relative flex max-h-[80dvh] flex-col rounded-t-2xl has-[[data-expanded]]:h-[80dvh] bg-surface pt-3 pb-[env(safe-area-inset-bottom)]"
          onClick={(event) => event.stopPropagation()}
        >
          <span className="mx-auto h-1 w-9 shrink-0 rounded-full bg-line" />
          {close}
          {children}
        </section>
      </div>
    )
  return (
    <section
      aria-label={t('ask.explain')}
      className={cn(
        'absolute end-0 bottom-0 z-20 flex w-[392px] max-w-full flex-col border-s border-line bg-surface shadow-[-12px_0_32px_rgba(20,20,30,0.06)]',
        className ?? 'top-0',
      )}
    >
      {close}
      {children}
    </section>
  )
}
