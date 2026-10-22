import type { ProposalRow } from '@keiko/core'
import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/lib/i18n/useT'
import { CommandCall } from './CommandCall'

/** The commands a proposal runs, in order. */
export function CommandLog({ proposal }: { proposal: ProposalRow }) {
  const t = useT()
  return (
    <ol className="flex flex-col gap-2">
      {proposal.items.map((item, i) => (
        <li
          key={item.itemId}
          className={cn(
            'flex gap-3 rounded-lg border border-line bg-surface px-3.5 py-2.5',
            item.status === 'rejected' && 'opacity-50',
          )}
        >
          <span className="pt-px font-mono text-meta text-ink-4">{i + 1}</span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {item.status === 'rejected' && (
              <span className="text-caption text-ink-4 uppercase">{t('ask.leftOut')}</span>
            )}
            <CommandCall item={item} />
          </div>
        </li>
      ))}
    </ol>
  )
}
