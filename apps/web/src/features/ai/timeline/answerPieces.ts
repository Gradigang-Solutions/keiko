import type { ToolResultInfo } from '@keiko/ai'
import { QUICK_REPLIES, type ToolView } from '@keiko/commands'
import type { Segment } from '../chat/liveAnswer'

export type Piece =
  | { kind: 'thinking'; text: string; live: boolean }
  | { kind: 'text'; text: string }
  | { kind: 'tool'; tool: ToolView }
  | { kind: 'search'; query: string }
  | { kind: 'sources'; sources: { url: string; title: string }[] }

export const infoOf = (result: NonNullable<ToolView['result']>): ToolResultInfo =>
  result.info ?? { kind: 'applied' }

/** Quick replies aren't a call the user needs to see: they show as chips once done. */
export function piecesOf(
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

export function tallyOf(pieces: readonly Piece[]) {
  const tally = { reads: 0, proposed: 0, refused: 0, applied: 0, searches: 0 }
  for (const piece of pieces) {
    if (piece.kind === 'search') tally.searches++
    if (piece.kind !== 'tool' || !piece.tool.result) continue
    const { result } = piece.tool
    const kind = result.error ? null : infoOf(result).kind
    if (kind === null) tally.refused++
    else if (kind === 'proposed') tally.proposed++
    else if (kind === 'read') tally.reads++
    else tally.applied++
  }
  return tally
}

type Shown = { kind: 'piece'; piece: Piece } | { kind: 'activity'; pieces: Piece[] }

/** Two or more calls in a row fold into one activity group. */
export function grouped(pieces: readonly Piece[]): Shown[] {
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
