import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/lib/i18n/useT'
import { useBrowse } from '../browse/state/useBrowse'
import { BulkDialogs } from './dialogs/BulkDialogs'
import { MoreActionsMenu } from './MoreActionsMenu'
import { useBulkActions } from './useBulkActions'
import { useBulkBar } from './useBulkBar'

/** The bottom bar on phone while cards are selected. */
export function PhoneBulkBar() {
  const { selected } = useBrowse()
  return selected.size > 0 && <Bar />
}

function Bar() {
  const t = useT()
  const bar = useBulkBar()
  const { main, more, deleting } = useBulkActions(bar)
  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t border-line bg-surface px-2 pt-2 pb-safe-sheet">
        {[...main, deleting].map((action) => (
          <button
            key={action.key}
            type="button"
            className={cn('px-2 text-ui font-medium', action.tone ?? 'text-brand-text')}
            onClick={action.run}
          >
            {action.label}
          </button>
        ))}
        <MoreActionsMenu
          actions={more}
          trigger={
            <button type="button" className="px-2 text-ui font-medium text-brand-text">
              {t('browse.more')}
            </button>
          }
        />
      </nav>
      <BulkDialogs bar={bar} />
    </>
  )
}
