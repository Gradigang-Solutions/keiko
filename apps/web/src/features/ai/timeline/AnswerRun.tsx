import { chatTools, type AnswerEnd, type StoredMessage } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n/useT'
import { AiMark } from '../AiMark'
import { ProposalCard } from '../proposals/ProposalCard'
import { Pieces } from './Pieces'
import { piecesOf, type Piece } from './answerPieces'

/** One answer: its pieces, status lines and proposals in order, with the AI mark. */
export function AnswerRun({
  messages,
  live,
  working,
  lastStatusId,
  proposalAt,
  onContinue,
  compact,
  after,
  replies,
  onReply,
}: {
  messages: readonly StoredMessage[]
  /** The answer under way, when it adds to this run. */
  live: readonly Piece[] | null
  working: boolean
  lastStatusId: string | null
  /** Where each proposal shows: the message that last added to it. */
  proposalAt: ReadonlyMap<string, string>
  onContinue: () => void
  compact?: boolean | undefined
  after?: ReactNode
  replies: readonly string[] | null
  onReply?: ((reply: string) => void) | undefined
}) {
  const tools = chatTools(messages)
  const blocks: ReactNode[] = []
  let chunk: Piece[] = []
  const flush = (key: string, last = false) => {
    if (chunk.length > 0 || last)
      blocks.push(<Pieces key={key} pieces={chunk} working={last && working} />)
    chunk = []
  }
  for (const { id, entry } of messages) {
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
          last={id === lastStatusId}
          onContinue={onContinue}
        />,
      )
    } else if (entry.role === 'proposal' && proposalAt.get(entry.proposalId) === id) {
      flush(`before-${id}`)
      blocks.push(<ProposalCard key={id} proposalId={entry.proposalId} />)
    }
  }
  if (live) chunk.push(...live)
  flush('end', live !== null)
  const content = (
    <>
      {blocks}
      {after}
      {replies && replies.length > 0 && onReply && (
        <QuickReplies replies={replies} onPick={onReply} />
      )}
    </>
  )
  if (compact) return <div className="flex min-w-0 flex-col gap-3">{content}</div>
  return (
    <div className="flex gap-3">
      <AiMark />
      <div className="flex min-w-0 flex-1 flex-col gap-3">{content}</div>
    </div>
  )
}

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
    <div className="flex flex-wrap items-center gap-3 text-ui text-ink-3">
      <span className={cn(end === 'failed' && 'text-red')}>{text}</span>
      {last && end !== 'refused' && (
        <Button variant="outline" size="xs" onClick={onContinue}>
          {t(action)}
        </Button>
      )}
    </div>
  )
}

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
          className="rounded-full border border-brand/30 bg-brand-soft px-3 py-1.5 text-body text-brand-text hover:border-brand/60"
          onClick={() => onPick(reply)}
        >
          {reply}
        </button>
      ))}
    </div>
  )
}
