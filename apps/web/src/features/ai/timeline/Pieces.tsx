import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@keiko/ui-web/components/collapsible'
import { ChevronDown } from 'lucide-react'
import { MarkdownView } from '@/components/cards/MarkdownView'
import { Shimmer } from '@/components/feedback/Shimmer'
import { useT } from '@/lib/i18n/useT'
import { Activity } from './Activity'
import { ActivityRow } from './ActivityRow'
import { grouped, type Piece } from './answerPieces'

/** An answer's pieces in order: text, thinking, calls (grouped), searches and sources. */
export function Pieces({ pieces, working }: { pieces: readonly Piece[]; working: boolean }) {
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
            return <Thinking key={i} piece={piece} />
          case 'text':
            return <MarkdownView key={i} source={piece.text} />
          case 'tool':
            return <ActivityRow key={piece.tool.id} piece={piece} />
          case 'search':
            return <ActivityRow key={i} piece={piece} />
          case 'sources':
            return <Sources key={i} sources={piece.sources} />
        }
      })}
      {working &&
        shown.at(-1)?.kind !== 'activity' &&
        !(lastShown?.kind === 'thinking' && lastShown.live) && (
          <Shimmer className="self-start text-lead">{t('ask.thinking')}…</Shimmer>
        )}
    </>
  )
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
