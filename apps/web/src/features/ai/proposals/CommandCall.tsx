import type { ProposalItem } from '@keiko/core'
import { useCommandTitle } from '@/lib/i18n/useCommandTitle'

/** A command a proposal runs: its title, id and params. */
export function CommandCall({ item, titled = true }: { item: ProposalItem; titled?: boolean }) {
  const commandTitle = useCommandTitle()
  return (
    <div className="flex flex-col gap-1">
      <span className="flex flex-wrap items-baseline gap-x-2 text-ui">
        {titled && <span className="text-ink-2">{commandTitle(item.commandId)}</span>}
        <code dir="ltr" className="font-mono text-meta text-ink-4">
          {item.commandId}
        </code>
      </span>
      <pre
        dir="ltr"
        className="max-h-48 overflow-auto rounded-md bg-pane px-2.5 py-2 font-mono text-caption break-words whitespace-pre-wrap text-ink-3"
      >
        {JSON.stringify(item.params, null, 2)}
      </pre>
    </div>
  )
}
