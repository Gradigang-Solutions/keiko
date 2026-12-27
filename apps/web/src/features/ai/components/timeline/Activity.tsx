import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@keiko/ui-web/components/collapsible'
import { ChevronDown } from 'lucide-react'
import { Shimmer } from '@/shared/ui/feedback/Shimmer'
import { metaLine } from '@/shared/lib/metaLine'
import { useT } from '@/shared/hooks/i18n/useT'
import { ActivityRow } from './ActivityRow'
import { tallyOf, type Piece } from '../../lib/answerPieces'

export function Activity({ pieces, working }: { pieces: readonly Piece[]; working: boolean }) {
  const t = useT()
  const tally = tallyOf(pieces)
  const summary = metaLine([
    tally.reads > 0 && t('ask.activity.reads', { count: tally.reads }),
    tally.searches > 0 && t('ask.activity.searches', { count: tally.searches }),
    tally.proposed > 0 && t('ask.activity.proposed', { count: tally.proposed }),
    tally.applied > 0 && t('ask.activity.applied', { count: tally.applied }),
    tally.refused > 0 && t('ask.activity.refused', { count: tally.refused }),
  ])
  return (
    <Collapsible className="text-ui text-ink-3">
      <CollapsibleTrigger className="group flex max-w-full items-center gap-1.5 text-start hover:text-ink-1">
        {working && <Shimmer className="shrink-0">{t('ask.activity.working')}</Shimmer>}
        {working && summary && <span className="text-ink-4">·</span>}
        <span className="truncate">
          {working ? summary : summary.charAt(0).toLocaleUpperCase() + summary.slice(1)}
        </span>
        <ChevronDown className="size-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-2 flex flex-col gap-2 border-s-2 border-line ps-3">
          {pieces.map((piece, i) =>
            piece.kind === 'thinking' || piece.kind === 'search' || piece.kind === 'tool' ? (
              // react-doctor-disable-next-line react-doctor/no-array-index-as-key -- an answer's pieces never reorder
              <ActivityRow key={piece.kind === 'tool' ? piece.tool.id : i} piece={piece} />
            ) : null,
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
