import type { ToolView } from '@keiko/commands'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@keiko/ui-web/components/collapsible'
import { cn } from '@keiko/ui-web/lib/utils'
import { Check, ChevronDown, CornerDownLeft, Globe } from 'lucide-react'
import { MarkdownView } from '@/components/cards/MarkdownView'
import { Shimmer } from '@/components/feedback/Shimmer'
import { Panel } from '@/components/panel/Panel'
import { useT } from '@/lib/i18n/useT'
import { infoOf, type Piece } from './answerPieces'

/** A thinking text, a web search or a tool call, as one row of the answer's activity. */
export function ActivityRow({
  piece,
}: {
  piece: Extract<Piece, { kind: 'thinking' | 'search' | 'tool' }>
}) {
  const t = useT()
  switch (piece.kind) {
    case 'thinking':
      return (
        <div className="mt-1.5 border-s-2 border-line ps-3">
          <MarkdownView source={piece.text} size="ui" />
        </div>
      )
    case 'search':
      return (
        <span dir="auto" className="flex items-center gap-1.5 text-ui text-ink-3">
          <Globe className="size-3.5 shrink-0 text-ink-4" />
          {t('ask.activity.searched', { query: piece.query })}
        </span>
      )
    case 'tool':
      return <ToolRow tool={piece.tool} />
  }
}

function ToolRow({ tool }: { tool: ToolView }) {
  const summary = useResultSummary()
  const failed = tool.result?.error === true
  return (
    <Collapsible asChild>
      <Panel size="sm">
        <CollapsibleTrigger className="group flex w-full items-center gap-2 px-3 py-2 text-start">
          <span dir="ltr" className="min-w-0 flex-1 truncate font-mono text-ui text-ink-2">
            {tool.name}
            <span className="text-ink-4">({argsOf(tool.input)})</span>
          </span>
          <span
            className={cn(
              'flex shrink-0 items-center gap-1 text-meta',
              // A call sent back (a card that broke a rule) is the checks at work, not a failure.
              failed ? 'text-ink-4' : tool.result ? 'text-green' : 'text-ink-4',
            )}
          >
            {tool.result &&
              (failed ? (
                <CornerDownLeft className="size-3.5 rtl:-scale-x-100" />
              ) : (
                <Check className="size-3.5" />
              ))}
            <Shimmer active={!tool.result}>{summary(tool.result)}</Shimmer>
          </span>
          <ChevronDown className="size-3.5 shrink-0 text-ink-4 transition-transform group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <pre
            dir="ltr"
            className="max-h-64 overflow-auto border-t border-line-soft px-3 py-2 font-mono text-caption break-all whitespace-pre-wrap text-ink-3"
          >
            {JSON.stringify(tool.input, null, 2)}
            {tool.result ? `\n\n${tool.result.content}` : ''}
          </pre>
        </CollapsibleContent>
      </Panel>
    </Collapsible>
  )
}

function argsOf(input: unknown): string {
  if (input === null || typeof input !== 'object') return ''
  const text = Object.entries(input as Record<string, unknown>)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join(', ')
  return text.length > 60 ? `${text.slice(0, 59)}…` : text
}

function useResultSummary() {
  const t = useT()
  return (result: ToolView['result']): string => {
    if (!result) return t('ask.toolRunning')
    if (result.error) return t('ask.toolSentBack')
    const info = infoOf(result)
    if (info.kind === 'proposed') return t('ask.toolProposed')
    if (info.count !== undefined) return t('ask.toolResults', { count: info.count })
    return t('ask.toolDone')
  }
}
