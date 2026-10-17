import type { AnswerEnd, ChatEntry } from '@keiko/commands'
import { renderMarkdown } from '@keiko/markdown'
import { Button } from '@keiko/ui-web/components/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@keiko/ui-web/components/collapsible'
import { cn } from 'cn'
import { Check, ChevronDown, FileText, Image, Sparkle, X } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useT } from '@/lib/language'
import type { Segment, ToolView } from './live'
import { ProposalCard } from './ProposalCard'

/** A message of the chat, as the screen lists them. */
export interface StoredMessage {
  id: string
  at: number
  entry: ChatEntry
}

/** The model's text, in Markdown, in the reading face. */
function AnswerText({ text }: { text: string }) {
  const html = useMemo(() => renderMarkdown(text), [text])
  return (
    <div
      dir="auto"
      className="card-face font-serif text-[16.5px] leading-[1.6]"
      // Card faces are centred (card.css, outside Tailwind's layers): an answer reads from the start.
      style={{ textAlign: 'start' }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

/** A reasoning summary, written in Markdown as the answer is (its headings in bold). */
function ThinkingText({ text }: { text: string }) {
  const html = useMemo(() => renderMarkdown(text), [text])
  return (
    <div
      dir="auto"
      className="card-face mt-1.5 border-s-2 border-line ps-3 text-[13px] leading-[1.55]"
      style={{ textAlign: 'start' }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

/** The model's reasoning summary, closed unless opened (architecture/ai.md §6). */
function Thinking({ text, live }: { text: string; live: boolean }) {
  const t = useT()
  return (
    <Collapsible className="text-[13px] text-ink-3">
      <CollapsibleTrigger className="group flex items-center gap-1.5 hover:text-ink-1">
        <span className={cn(live && 'ai-shimmer')}>{t(live ? 'ask.thinking' : 'ask.thought')}</span>
        <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ThinkingText text={text} />
      </CollapsibleContent>
    </Collapsible>
  )
}

/** A call's arguments in a few characters: `(latest)`, `(query: "light")`. */
function argsOf(input: unknown): string {
  if (input === null || typeof input !== 'object') return ''
  const text = Object.entries(input as Record<string, unknown>)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join(', ')
  return text.length > 60 ? `${text.slice(0, 59)}…` : text
}

/** What a tool answered, in a few words. */
function useResultSummary() {
  const t = useT()
  return (result: ToolView['result']): string => {
    if (!result) return t('ask.toolRunning')
    if (result.error) return t('ask.toolRefused')
    if (result.content.startsWith('Proposed to the user')) return t('ask.toolProposed')
    try {
      const value = JSON.parse(result.content) as unknown
      if (Array.isArray(value)) return t('ask.toolResults', { count: value.length })
    } catch {
      // Not JSON (cut): "done" is enough.
    }
    return t('ask.toolDone')
  }
}

/** A tool call, always shown so the user sees what was read (09 §5); opens to its details. */
function ToolRow({ tool }: { tool: ToolView }) {
  const summary = useResultSummary()
  const failed = tool.result?.error === true
  return (
    <Collapsible className="rounded-lg border border-line bg-surface text-[13px]">
      <CollapsibleTrigger className="group flex w-full items-center gap-2 px-3 py-2 text-start">
        <span dir="ltr" className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-ink-2">
          {tool.name}
          <span className="text-ink-4">({argsOf(tool.input)})</span>
        </span>
        <span
          className={cn(
            'flex shrink-0 items-center gap-1 text-[12px]',
            failed ? 'text-red' : tool.result ? 'text-green' : 'text-ink-4',
          )}
        >
          {tool.result && (failed ? <X className="size-3.5" /> : <Check className="size-3.5" />)}
          <span className={cn(!tool.result && 'ai-shimmer')}>{summary(tool.result)}</span>
        </span>
        <ChevronDown className="size-3.5 shrink-0 text-ink-4 transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <pre
          dir="ltr"
          className="max-h-64 overflow-auto border-t border-line-soft px-3 py-2 font-mono text-[11.5px] break-all whitespace-pre-wrap text-ink-3"
        >
          {JSON.stringify(tool.input, null, 2)}
          {tool.result ? `\n\n${tool.result.content}` : ''}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** The web pages an answer drew on. */
function Sources({ sources }: { sources: { url: string; title: string }[] }) {
  const t = useT()
  const unique = [...new Map(sources.map((source) => [source.url, source])).values()]
  return (
    <div className="flex flex-col gap-1 text-[12.5px]">
      <span className="text-ink-4">{t('ask.sources')}</span>
      <ol className="flex flex-col gap-0.5">
        {unique.map((source) => (
          <li key={source.url} className="truncate">
            <a
              href={source.url}
              target="_blank"
              rel="noreferrer noopener"
              dir="auto"
              className="text-brand-text hover:underline"
            >
              {source.title || source.url}
            </a>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** One stretch of an answer: its thinking, its text, its tool calls and sources. */
export function AnswerPart({
  text,
  reasoning,
  tools,
  sources,
  live,
}: Pick<Segment, 'text' | 'reasoning' | 'tools' | 'sources'> & { live: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      {reasoning && <Thinking text={reasoning} live={live && !text && tools.length === 0} />}
      {text && <AnswerText text={text} />}
      {tools.map((tool) => (
        <ToolRow key={tool.id} tool={tool} />
      ))}
      {sources.length > 0 && <Sources sources={sources} />}
    </div>
  )
}

/** What the user wrote, with the files it carried. */
function UserBubble({ entry }: { entry: Extract<ChatEntry, { role: 'user' }> }) {
  const files = entry.parts.flatMap((part) => (part.type === 'file' ? [part] : []))
  const text = entry.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n')
  return (
    <div className="flex flex-col items-end gap-1.5">
      {files.map((file) => (
        <span
          key={file.hash}
          className="flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-[12.5px] text-ink-2"
        >
          {file.mediaType === 'application/pdf' ? (
            <FileText className="size-3.5 text-red" />
          ) : (
            <Image className="size-3.5" />
          )}
          <span dir="auto">{file.name}</span>
        </span>
      ))}
      <div
        dir="auto"
        className="max-w-[85%] rounded-xl bg-pane px-3.5 py-2.5 text-[14.5px] whitespace-pre-wrap text-ink-1"
      >
        {text}
      </div>
    </div>
  )
}

/** How an answer ended when it didn't simply finish, with what can be done about it. */
function Status({
  end,
  error,
  last,
  onContinue,
}: {
  end: Exclude<AnswerEnd, 'done'>
  error?: string | undefined
  last: boolean
  onContinue: () => void
}) {
  const t = useT()
  const text = {
    stopped: t('ask.stopped'),
    stepLimit: t('ask.paused'),
    maxTokens: t('ask.maxTokens'),
    refused: t('ask.refused'),
    failed: t('ask.failed', { error: error ?? '' }),
  }[end]
  const action = end === 'stepLimit' || end === 'maxTokens' ? 'ask.continue' : 'ask.retry'
  return (
    <div className="flex flex-wrap items-center gap-3 text-[13px] text-ink-3">
      <span className={cn(end === 'failed' && 'text-red')}>{text}</span>
      {last && end !== 'refused' && (
        <Button variant="outline" size="xs" onClick={onContinue}>
          {t(action)}
        </Button>
      )}
    </div>
  )
}

/** The AI's side of the conversation: the ✦ mark, then what it said and did. */
function FromAi({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span
        aria-hidden
        className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-text"
      >
        <Sparkle className="size-3.5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">{children}</div>
    </div>
  )
}

/** A run of the chat: what the user wrote, or one answer (its messages up to the next one). */
type Run = { kind: 'user'; message: StoredMessage } | { kind: 'answer'; messages: StoredMessage[] }

function runsOf(messages: readonly StoredMessage[]): Run[] {
  const runs: Run[] = []
  for (const message of messages) {
    const { entry } = message
    const fromUser = entry.role === 'user' && entry.parts.some((part) => part.type !== 'toolResult')
    if (fromUser) {
      runs.push({ kind: 'user', message })
      continue
    }
    const last = runs.at(-1)
    if (last?.kind === 'answer') last.messages.push(message)
    else runs.push({ kind: 'answer', messages: [message] })
  }
  return runs
}

/** Tool calls of an answer's messages, with their results (which come in the next message). */
function toolsOf(messages: readonly StoredMessage[]): Map<string, ToolView> {
  const tools = new Map<string, ToolView>()
  for (const { entry } of messages) {
    if (entry.role === 'assistant') {
      for (const part of entry.parts)
        if (part.type === 'toolCall')
          tools.set(part.id, { id: part.id, name: part.name, input: part.input })
    }
    if (entry.role === 'user') {
      for (const part of entry.parts) {
        const call = part.type === 'toolResult' ? tools.get(part.id) : undefined
        if (call && part.type === 'toolResult')
          call.result = { content: part.content, error: part.error === true }
      }
    }
  }
  return tools
}

/**
 * The conversation: the stored messages, then the answer being written (the stretches of it not
 * stored yet), anchored to the bottom.
 */
export function Timeline({
  messages,
  live,
  running,
  onContinue,
}: {
  messages: readonly StoredMessage[]
  live: readonly Segment[]
  running: boolean
  onContinue: () => void
}) {
  const runs = runsOf(messages)
  // The chat's last word, when it's a status (the answer's proposal may follow it): its action shows.
  const lastStatus = messages.findLastIndex((message) => message.entry.role === 'status')
  const lastStatusId =
    lastStatus >= 0 &&
    messages.slice(lastStatus + 1).every((message) => message.entry.role === 'proposal')
      ? messages[lastStatus]!.id
      : null
  const stored = new Set(messages.map((message) => message.id))
  // What's written but not stored yet (an empty stretch, as an answer's end opens, shows nothing).
  const pending = live.filter(
    (segment) =>
      (segment.savedAs === null || !stored.has(segment.savedAs)) &&
      (segment.text || segment.reasoning || segment.tools.length > 0 || segment.sources.length > 0),
  )
  const lastRun = runs.at(-1)
  // The answer being written joins the stored messages of its answer.
  const liveJoins = running && lastRun?.kind === 'answer'
  // Waiting on the model (its first word, or its next round after the tools): "Thinking…".
  const last = pending.at(-1)
  const waiting =
    running && (!last || (!last.text && !last.reasoning && last.tools.every((tool) => tool.result)))
  return (
    <div className="flex flex-col gap-6">
      {runs.map((run, i) => {
        if (run.kind === 'user')
          return <UserBubble key={run.message.id} entry={run.message.entry as never} />
        const tools = toolsOf(run.messages)
        const withLive = liveJoins && i === runs.length - 1
        return (
          <FromAi key={run.messages[0]!.id}>
            {run.messages.map(({ id, entry }) => {
              if (entry.role === 'assistant') {
                const text = entry.parts.flatMap((part) =>
                  part.type === 'text' ? [part.text] : [],
                )
                const calls = entry.parts.flatMap((part) =>
                  part.type === 'toolCall' ? [tools.get(part.id)!] : [],
                )
                return (
                  <AnswerPart
                    key={id}
                    text={text.join('\n\n')}
                    reasoning={entry.reasoning ?? ''}
                    tools={calls}
                    sources={entry.sources ?? []}
                    live={false}
                  />
                )
              }
              if (entry.role === 'status')
                return (
                  <Status
                    key={id}
                    end={entry.end}
                    error={entry.error}
                    last={id === lastStatusId && !running}
                    onContinue={onContinue}
                  />
                )
              if (entry.role === 'proposal')
                return <ProposalCard key={id} proposalId={entry.proposalId} />
              return null
            })}
            {withLive && <LiveParts segments={pending} running={running} />}
            {withLive && waiting && <Working />}
          </FromAi>
        )
      })}
      {(pending.length > 0 || running) && !liveJoins && (
        <FromAi>
          <LiveParts segments={pending} running={running} />
          {waiting && <Working />}
        </FromAi>
      )}
    </div>
  )
}

/** While the model is yet to write: "Thinking…", a light sweeping across it. */
function Working() {
  const t = useT()
  return <span className="ai-shimmer self-start text-[14.5px]">{t('ask.thinking')}…</span>
}

function LiveParts({ segments, running }: { segments: readonly Segment[]; running: boolean }) {
  return (
    <>
      {segments.map((segment, i) => (
        <AnswerPart key={i} {...segment} live={running && i === segments.length - 1} />
      ))}
    </>
  )
}
