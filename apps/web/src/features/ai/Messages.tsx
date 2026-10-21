import type { ToolResultInfo } from '@keiko/ai'
import { QUICK_REPLIES, type AnswerEnd, type ChatEntry } from '@keiko/commands'
import { renderMarkdown } from '@keiko/markdown'
import { Button } from '@keiko/ui-web/components/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@keiko/ui-web/components/collapsible'
import { cn } from 'cn'
import { Check, ChevronDown, CornerDownLeft, Globe, Sparkle } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useT } from '@/lib/language'
import type { Segment, ToolView } from './live'
import { SessionChart, TrendChart } from './Charts'
import { ContextChip } from './ContextChip'
import { ProposalCard } from './ProposalCard'

/** A message of the chat, as the screen lists them. */
export interface StoredMessage {
  id: string
  at: number
  entry: ChatEntry
}

/** An explanation's closing "Memory hook:" line (the explain task's), apart from the text above it. */
const HOOK = /\n\s*\**Memory hook\**\s*[:—–-]\s*\**\s*(.+?)\s*$/i

/** The model's text, in Markdown, in the reading face; an explanation's memory hook as a callout. */
function AnswerText({ text }: { text: string }) {
  const t = useT()
  const hook = HOOK.exec(`\n${text}`)
  const body = hook ? `\n${text}`.slice(0, hook.index) : text
  const html = useMemo(() => renderMarkdown(body), [body])
  // Written in Markdown as the rest of the answer is (its math included), on one line.
  const hookSource = hook?.[1] ?? ''
  const hookHtml = useMemo(() => renderMarkdown(hookSource), [hookSource])
  return (
    <>
      <div
        dir="auto"
        className="card-face font-serif text-[16.5px] leading-[1.6]"
        // Card faces are centred (card.css, outside Tailwind's layers): an answer reads from the start.
        style={{ textAlign: 'start' }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {hook && (
        <div dir="auto" className="rounded-lg bg-brand-soft px-3.5 py-2.5 text-[13px] text-ink-2">
          <b className="font-semibold text-ink-1">{t('ask.memoryHook')}</b> —{' '}
          <span className="[&_p]:inline" dangerouslySetInnerHTML={{ __html: hookHtml }} />
        </div>
      )}
    </>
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

/**
 * What a tool's result is (its `info`). A chat kept before results carried it tells by the call:
 * a read verb's name, or the words a proposed change's result began with.
 */
function infoOf(name: string, result: NonNullable<ToolView['result']>): ToolResultInfo {
  if (result.info) return result.info
  if (result.content.startsWith('Proposed to the user')) return { kind: 'proposed' }
  return { kind: /_(list|get|search|count)$/.test(name) ? 'read' : 'applied' }
}

/** What a tool answered, in a few words. */
function useResultSummary() {
  const t = useT()
  return (tool: ToolView): string => {
    const { result } = tool
    if (!result) return t('ask.toolRunning')
    if (result.error) return t('ask.toolSentBack')
    const info = infoOf(tool.name, result)
    if (info.kind === 'proposed') return t('ask.toolProposed')
    if (info.count !== undefined) return t('ask.toolResults', { count: info.count })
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
            // A call sent back (a card that broke a rule) is the checks at work: the model fixes it.
            failed ? 'text-ink-4' : tool.result ? 'text-green' : 'text-ink-4',
          )}
        >
          {tool.result &&
            (failed ? (
              <CornerDownLeft className="size-3.5 rtl:-scale-x-100" />
            ) : (
              <Check className="size-3.5" />
            ))}
          <span className={cn(!tool.result && 'ai-shimmer')}>{summary(tool)}</span>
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

/** A piece of an answer, in the order it was written. */
type Piece =
  | { kind: 'thinking'; text: string; live: boolean }
  | { kind: 'text'; text: string }
  | { kind: 'tool'; tool: ToolView }
  | { kind: 'search'; query: string }
  | { kind: 'sources'; sources: { url: string; title: string }[] }

/**
 * A stretch of an answer as its pieces: thinking, web searches, text, tool calls, sources. Quick
 * replies aren't a call the user needs to see: they show as chips once the answer is done.
 */
function piecesOf(
  part: Pick<Segment, 'text' | 'reasoning' | 'tools' | 'sources' | 'searches'>,
  live: boolean,
): Piece[] {
  const tools = part.tools.filter((tool) => tool.name !== QUICK_REPLIES)
  return [
    ...(part.reasoning
      ? [
          {
            kind: 'thinking' as const,
            text: part.reasoning,
            live: live && !part.text && tools.length === 0,
          },
        ]
      : []),
    ...part.searches.map((query) => ({ kind: 'search' as const, query })),
    ...(part.text ? [{ kind: 'text' as const, text: part.text }] : []),
    ...tools.map((tool) => ({ kind: 'tool' as const, tool })),
    ...(part.sources.length > 0 ? [{ kind: 'sources' as const, sources: part.sources }] : []),
  ]
}

/** What a run of tool calls did, counted: lookups, proposals, sends back, changes, searches. */
function tallyOf(pieces: readonly Piece[]) {
  const tally = { reads: 0, proposed: 0, refused: 0, applied: 0, searches: 0 }
  for (const piece of pieces) {
    if (piece.kind === 'search') tally.searches++
    if (piece.kind !== 'tool' || !piece.tool.result) continue
    const { name, result } = piece.tool
    const kind = result.error ? null : infoOf(name, result).kind
    if (kind === null) tally.refused++
    else if (kind === 'proposed') tally.proposed++
    else if (kind === 'read') tally.reads++
    else tally.applied++
  }
  return tally
}

/**
 * A run of tool calls (and the thinking between them) as one line, closed like Thinking: what
 * they did, counted ("Looked up 3 things · proposed 10 changes · 6 sent back by a check"); opens
 * to each call. While it runs, "Working" shimmers before the counts so far.
 */
function Activity({ pieces, working }: { pieces: readonly Piece[]; working: boolean }) {
  const t = useT()
  const tally = tallyOf(pieces)
  const said = [
    tally.reads > 0 && t('ask.activity.reads', { count: tally.reads }),
    tally.searches > 0 && t('ask.activity.searches', { count: tally.searches }),
    tally.proposed > 0 && t('ask.activity.proposed', { count: tally.proposed }),
    tally.applied > 0 && t('ask.activity.applied', { count: tally.applied }),
    tally.refused > 0 && t('ask.activity.refused', { count: tally.refused }),
  ].filter((part): part is string => Boolean(part))
  const summary = said.join(' · ')
  return (
    <Collapsible className="text-[13px] text-ink-3">
      <CollapsibleTrigger className="group flex max-w-full items-center gap-1.5 text-start hover:text-ink-1">
        {working && <span className="ai-shimmer shrink-0">{t('ask.activity.working')}</span>}
        {working && summary && <span className="text-ink-4">·</span>}
        <span className="truncate">
          {working ? summary : summary.charAt(0).toLocaleUpperCase() + summary.slice(1)}
        </span>
        <ChevronDown className="size-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-2 flex flex-col gap-2 border-s-2 border-line ps-3">
          {pieces.map((piece, i) =>
            piece.kind === 'thinking' ? (
              <ThinkingText key={i} text={piece.text} />
            ) : piece.kind === 'search' ? (
              <span
                key={i}
                dir="auto"
                className="flex items-center gap-1.5 text-[12.5px] text-ink-3"
              >
                <Globe className="size-3.5 shrink-0 text-ink-4" />
                {t('ask.activity.searched', { query: piece.query })}
              </span>
            ) : piece.kind === 'tool' ? (
              <ToolRow key={piece.tool.id} tool={piece.tool} />
            ) : null,
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** Pieces grouped as they're shown: runs of tool calls folded into one line. */
type Shown = { kind: 'piece'; piece: Piece } | { kind: 'activity'; pieces: Piece[] }

/** Folds each run of two calls or searches or more (thinking between them included) into a line. */
function grouped(pieces: readonly Piece[]): Shown[] {
  const shown: Shown[] = []
  let run: Piece[] = []
  const flush = () => {
    const calls = run.filter((piece) => piece.kind === 'tool' || piece.kind === 'search').length
    if (calls >= 2) shown.push({ kind: 'activity', pieces: run })
    else for (const piece of run) shown.push({ kind: 'piece', piece })
    run = []
  }
  for (const piece of pieces) {
    if (piece.kind === 'thinking' || piece.kind === 'tool' || piece.kind === 'search')
      run.push(piece)
    else {
      flush()
      shown.push({ kind: 'piece', piece })
    }
  }
  flush()
  return shown
}

/** An answer's pieces as the chat shows them. */
function Pieces({ pieces, working }: { pieces: readonly Piece[]; working: boolean }) {
  const t = useT()
  const shown = grouped(pieces)
  // A thinking row of its own shimmers already.
  const end = shown.at(-1)
  const lastShown = end?.kind === 'piece' ? end.piece : null
  return (
    <>
      {shown.map((item, i) => {
        const last = i === shown.length - 1
        if (item.kind === 'activity')
          return <Activity key={i} pieces={item.pieces} working={working && last} />
        const { piece } = item
        switch (piece.kind) {
          case 'thinking':
            return <Thinking key={i} text={piece.text} live={piece.live} />
          case 'text':
            return <AnswerText key={i} text={piece.text} />
          case 'tool':
            return <ToolRow key={piece.tool.id} tool={piece.tool} />
          case 'search':
            return (
              <span key={i} dir="auto" className="flex items-center gap-1.5 text-[13px] text-ink-3">
                <Globe className="size-3.5 shrink-0 text-ink-4" />
                {t('ask.activity.searched', { query: piece.query })}
              </span>
            )
          case 'sources':
            return <Sources key={i} sources={piece.sources} />
        }
      })}
      {working &&
        shown.at(-1)?.kind !== 'activity' &&
        !(lastShown?.kind === 'thinking' && lastShown.live) && <Working />}
    </>
  )
}

/** What the user wrote, with what it carried above it: its files, and what it pointed the AI at. */
function UserBubble({ entry }: { entry: Extract<ChatEntry, { role: 'user' }> }) {
  const t = useT()
  const files = entry.parts.flatMap((part) =>
    part.type === 'file'
      ? [{ kind: 'file' as const, hash: part.hash, name: part.name, mediaType: part.mediaType }]
      : [],
  )
  const carried = [...files, ...(entry.context ?? [])]
  // A screen's request shows as the user asked it, in their language, not as the model got it.
  const { intent } = entry
  const said = () => {
    switch (intent?.kind) {
      case 'explain':
        return t('ask.intent.explain')
      case 'propose':
        return t('ask.proposeCard')
      case 'fix':
        return t('ask.intent.fix', { reason: t(`ask.fixReason.${intent.reason}`) })
      case 'explainSelection':
        return `${t('ask.intent.explainSelection')}\n“${intent.text}”`
      case 'buildDeck':
        return t('ask.intent.buildDeck', { name: intent.name })
      case 'draftMaterial':
        return t('ask.intent.draftMaterial', { topic: intent.topic })
      case 'draftFromHighlights':
        return t('ask.intent.draftFromHighlights', { count: intent.count })
      case 'analyzeSession':
        return t('ask.intent.analyzeSession')
      case 'analyzeWeakSpots':
        return intent.topic
          ? t('ask.intent.weakSpots', { topic: intent.topic })
          : t('ask.suggest.lapses')
      case 'explainStats':
        return t('ask.intent.explainStats', { range: t(`stats.range.${intent.range}`) })
      case 'cleanUpTags':
        return t('ask.suggest.tags')
      default:
        return entry.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n')
    }
  }
  const text = said()
  // Charts the app draws from the data the model got: a session's, a trend's.
  const sessions = (entry.context ?? []).flatMap((item) =>
    item.kind === 'session' ? [item.id] : [],
  )
  return (
    <div className="flex flex-col items-end gap-1.5">
      {carried.length > 0 && (
        <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5">
          {carried.map((item, i) => (
            <ContextChip key={i} item={item} />
          ))}
        </div>
      )}
      {sessions.map((id) => (
        <SessionChart key={id} sessionId={id} />
      ))}
      {intent?.kind === 'explainStats' && <TrendChart intent={intent} />}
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

/** The replies an answer offered (09 §5), as chips that send the one picked. */
function QuickReplies({
  replies,
  onPick,
}: {
  replies: readonly string[]
  onPick: (reply: string) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {replies.map((reply) => (
        <button
          key={reply}
          type="button"
          dir="auto"
          className="rounded-full border border-brand/30 bg-brand-soft px-3 py-1.5 text-[13.5px] text-brand-text hover:border-brand/60"
          onClick={() => onPick(reply)}
        >
          {reply}
        </button>
      ))}
    </div>
  )
}

/** The quick replies an answer's messages end with, if it offered some. */
function repliesOf(messages: readonly StoredMessage[]): string[] | null {
  for (const { entry } of messages.toReversed()) {
    if (entry.role !== 'assistant') continue
    const call = entry.parts.find((part) => part.type === 'toolCall' && part.name === QUICK_REPLIES)
    const replies =
      call?.type === 'toolCall' ? (call.input as { replies?: unknown } | null)?.replies : null
    return Array.isArray(replies) ? replies.filter((r): r is string => typeof r === 'string') : null
  }
  return null
}

/** The AI's side of the conversation: the ✦ mark, then what it said and did. */
function FromAi({ compact, children }: { compact?: boolean | undefined; children: ReactNode }) {
  if (compact) return <div className="flex min-w-0 flex-col gap-3">{children}</div>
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
          call.result = {
            content: part.content,
            error: part.error === true,
            ...(part.info ? { info: part.info } : {}),
          }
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
  lastAt,
  onContinue,
  onReply,
  compact,
  afterFirstAnswer,
}: {
  messages: readonly StoredMessage[]
  live: readonly Segment[]
  running: boolean
  /** When the answer's last piece came (ms). */
  lastAt: number
  onContinue: () => void
  /** Sends a quick reply the last answer offered; none shown without it. */
  onReply?: (reply: string) => void
  /** A narrow panel's: no ✦ mark beside answers, and a card's explain request unshown. */
  compact?: boolean
  /** Shown under the first answer once it's written (an explanation's sources). */
  afterFirstAnswer?: ReactNode
}) {
  const quiet = useQuiet(running, lastAt)
  const runs = runsOf(messages)
  // The chat's last word, when it's a status (the answer's proposal may follow it): its action shows.
  const lastStatus = messages.findLastIndex((message) => message.entry.role === 'status')
  const lastStatusId =
    lastStatus >= 0 &&
    messages.slice(lastStatus + 1).every((message) => message.entry.role === 'proposal')
      ? messages[lastStatus]!.id
      : null
  const stored = new Set(messages.map((message) => message.id))
  // A proposal an answer added to again shows once, where it was last added to.
  const proposalAt = new Map<string, string>()
  for (const { id, entry } of messages)
    if (entry.role === 'proposal') proposalAt.set(entry.proposalId, id)
  // What's written but not stored yet (an empty stretch, as an answer's end opens, shows nothing).
  const pending = live.filter(
    (segment) =>
      (segment.savedAs === null || !stored.has(segment.savedAs)) &&
      (segment.text || segment.reasoning || segment.tools.length > 0 || segment.sources.length > 0),
  )
  const lastRun = runs.at(-1)
  // The answer being written joins the stored messages of its answer.
  const liveJoins = running && lastRun?.kind === 'answer'
  const livePieces = pending.flatMap((segment, i) =>
    piecesOf(segment, running && i === pending.length - 1),
  )
  // Something shimmers while the model is at work, unless its text is coming in: its first word,
  // its thinking or calls (the activity line), a pause in its text (a long call being written).
  const lastPiece = livePieces.at(-1)
  const working = running && (lastPiece?.kind !== 'text' || quiet)
  return (
    <div className="flex flex-col gap-6">
      {runs.map((run, i) => {
        if (run.kind === 'user') {
          const entry = run.message.entry as Extract<ChatEntry, { role: 'user' }>
          if (compact && entry.intent?.kind === 'explain') return null
          return <UserBubble key={run.message.id} entry={entry} />
        }
        const tools = toolsOf(run.messages)
        const withLive = liveJoins && i === runs.length - 1
        // An answer's content between its statuses and proposals, in order.
        const blocks: ReactNode[] = []
        let chunk: Piece[] = []
        const flush = (key: string, last = false) => {
          if (chunk.length > 0 || last)
            blocks.push(<Pieces key={key} pieces={chunk} working={last && working} />)
          chunk = []
        }
        for (const { id, entry } of run.messages) {
          if (entry.role === 'assistant') {
            chunk.push(
              ...piecesOf(
                {
                  text: entry.parts
                    .flatMap((part) => (part.type === 'text' ? [part.text] : []))
                    .join('\n\n'),
                  reasoning: entry.reasoning ?? '',
                  tools: entry.parts.flatMap((part) =>
                    part.type === 'toolCall' ? [tools.get(part.id)!] : [],
                  ),
                  sources: entry.sources ?? [],
                  searches: entry.searches ?? [],
                },
                false,
              ),
            )
          } else if (entry.role === 'status') {
            flush(`before-${id}`)
            blocks.push(
              <Status
                key={id}
                end={entry.end}
                error={entry.error}
                last={id === lastStatusId && !running}
                onContinue={onContinue}
              />,
            )
          } else if (entry.role === 'proposal' && proposalAt.get(entry.proposalId) === id) {
            flush(`before-${id}`)
            blocks.push(<ProposalCard key={id} proposalId={entry.proposalId} />)
          }
        }
        if (withLive) chunk.push(...livePieces)
        flush('end', withLive)
        const first = runs.findIndex((other) => other.kind === 'answer') === i
        const replies =
          onReply && !running && i === runs.length - 1 ? repliesOf(run.messages) : null
        return (
          <FromAi key={run.messages[0]!.id} compact={compact}>
            {blocks}
            {first && !withLive && afterFirstAnswer}
            {replies && replies.length > 0 && <QuickReplies replies={replies} onPick={onReply!} />}
          </FromAi>
        )
      })}
      {(pending.length > 0 || running) && !liveJoins && (
        <FromAi compact={compact}>
          <Pieces pieces={livePieces} working={working} />
        </FromAi>
      )}
    </div>
  )
}

/** How long text may pause before the chat shows the model's still at work. */
const PAUSE_MS = 1000

/** Whether a running answer's last piece came more than a moment ago. */
function useQuiet(running: boolean, lastAt: number): boolean {
  const [quiet, setQuiet] = useState(false)
  useEffect(() => {
    setQuiet(false)
    if (!running) return
    const timer = setTimeout(() => setQuiet(true), Math.max(0, lastAt + PAUSE_MS - Date.now()))
    return () => clearTimeout(timer)
  }, [running, lastAt])
  return quiet
}

/** While the model is yet to write: "Thinking…", a light sweeping across it. */
function Working() {
  const t = useT()
  return <span className="ai-shimmer self-start text-[14.5px]">{t('ask.thinking')}…</span>
}
