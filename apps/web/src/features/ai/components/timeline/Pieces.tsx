import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@keiko/ui-web/components/collapsible'
import { ChevronDown } from 'lucide-react'
import { MarkdownView } from '@/shared/ui/MarkdownView'
import { Shimmer } from '@/shared/ui/feedback/Shimmer'
import { useT } from '@/shared/hooks/i18n/useT'
import { Activity } from './Activity'
import { ActivityRow } from './ActivityRow'
import { grouped, type Piece } from '../../lib/answerPieces'

export function Pieces({ pieces, working }: { pieces: readonly Piece[]; working: boolean }) {
  const t = useT()
  const shown = grouped(pieces)
  const end = shown.at(-1)
  const lastShown = end?.kind === 'piece' ? end.piece : null
  return (
    <>
      {shown.map((item, i) =>
        item.kind === 'activity' ? (
          // react-doctor-disable-next-line react-doctor/no-array-index-as-key -- an answer's pieces never reorder
          <Activity key={i} pieces={item.pieces} working={working && item === end} />
        ) : (
          // react-doctor-disable-next-line react-doctor/no-array-index-as-key -- an answer's pieces never reorder
          <PieceRow key={item.piece.kind === 'tool' ? item.piece.tool.id : i} piece={item.piece} />
        ),
      )}
      {working &&
        shown.at(-1)?.kind !== 'activity' &&
        !(lastShown?.kind === 'thinking' && lastShown.live) && (
          <Shimmer className="self-start text-lead">{t('ask.thinking')}…</Shimmer>
        )}
    </>
  )
}

function PieceRow({ piece }: { piece: Piece }) {
  switch (piece.kind) {
    case 'thinking':
      return <Thinking piece={piece} />
    case 'text':
      return <MarkdownView source={piece.text} />
    case 'tool':
    case 'search':
      return <ActivityRow piece={piece} />
    case 'sources':
      return <Sources sources={piece.sources} />
  }
}

function Thinking({ piece }: { piece: Extract<Piece, { kind: 'thinking' }> }) {
  const t = useT()
  return (
    <Collapsible className="text-ui text-ink-3">
      <CollapsibleTrigger className="group flex items-center gap-1.5 hover:text-ink-1">
        <Shimmer active={piece.live}>{t(piece.live ? 'ask.thinking' : 'ask.thought')}</Shimmer>
        <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ActivityRow piece={piece} />
      </CollapsibleContent>
    </Collapsible>
  )
}

function Sources({ sources }: { sources: { url: string; title: string }[] }) {
  const t = useT()
  const unique = [...new Map(sources.map((source) => [source.url, source])).values()]
  return (
    <div className="flex flex-col gap-1 text-ui">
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
