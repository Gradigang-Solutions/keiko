import { chatReplies, chatRuns, type ChatEntry, type StoredMessage } from '@keiko/commands'
import { useEffect, useState, type ReactNode } from 'react'
import type { Segment } from '../chat/liveAnswer'
import { AnswerRun } from './AnswerRun'
import { piecesOf } from './answerPieces'
import { UserBubble } from './UserBubble'

/** A chat's messages and the answer under way, as your messages and the AI's answers. */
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
  lastAt: number
  onContinue: () => void
  onReply?: (reply: string) => void
  compact?: boolean
  afterFirstAnswer?: ReactNode
}) {
  const quiet = useQuiet(running, lastAt)
  const runs = chatRuns(messages)
  // The answer's proposal may follow its status.
  const lastStatus = messages.findLastIndex((message) => message.entry.role === 'status')
  const lastStatusId =
    lastStatus >= 0 &&
    !running &&
    messages.slice(lastStatus + 1).every((message) => message.entry.role === 'proposal')
      ? messages[lastStatus]!.id
      : null
  const stored = new Set(messages.map((message) => message.id))
  // A proposal an answer added to again shows once, where it was last added to.
  const proposalAt = new Map<string, string>()
  for (const { id, entry } of messages)
    if (entry.role === 'proposal') proposalAt.set(entry.proposalId, id)
  const pending = live.filter(
    (segment) =>
      (segment.savedAs === null || !stored.has(segment.savedAs)) &&
      (segment.text || segment.reasoning || segment.tools.length > 0 || segment.sources.length > 0),
  )
  const liveJoins = running && runs.at(-1)?.kind === 'answer'
  const livePieces = pending.flatMap((segment, i) =>
    piecesOf(segment, running && i === pending.length - 1),
  )
  // Something shimmers while the model works, unless its text is coming in; a pause in
  // the text is a long call being written.
  const working = running && (livePieces.at(-1)?.kind !== 'text' || quiet)
  const firstAnswer = runs.findIndex((run) => run.kind === 'answer')
  const shared = { working, lastStatusId, proposalAt, onContinue, compact }
  return (
    <div className="flex flex-col gap-6">
      {runs.map((run, i) => {
        if (run.kind === 'user') {
          const entry = run.message.entry as Extract<ChatEntry, { role: 'user' }>
          if (compact && entry.intent?.kind === 'explain') return null
          return <UserBubble key={run.message.id} entry={entry} />
        }
        const last = i === runs.length - 1
        const withLive = liveJoins && last
        return (
          <AnswerRun
            key={run.messages[0]!.id}
            {...shared}
            messages={run.messages}
            live={withLive ? livePieces : null}
            after={firstAnswer === i && !withLive && afterFirstAnswer}
            replies={onReply && !running && last ? chatReplies(run.messages) : null}
            onReply={onReply}
          />
        )
      })}
      {(pending.length > 0 || running) && !liveJoins && (
        <AnswerRun {...shared} messages={[]} live={livePieces} replies={null} />
      )}
    </div>
  )
}

const PAUSE_MS = 1000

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
