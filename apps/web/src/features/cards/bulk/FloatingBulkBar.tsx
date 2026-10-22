import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { ChevronDown, X } from 'lucide-react'
import { useRun } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { IconButton } from '@/components/buttons/IconButton'
import { useBrowse } from '../browse/state/useBrowse'
import { BulkDialogs } from './dialogs/BulkDialogs'
import { MoreActionsMenu } from './MoreActionsMenu'
import { useBulkActions } from './useBulkActions'
import { useBulkBar } from './useBulkBar'

/** The bar floating over the table while cards are selected. */
export function FloatingBulkBar() {
  const { selected } = useBrowse()
  return selected.size > 0 && <Bar />
}

function Bar() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const bar = useBulkBar()
  const { main, more, deleting } = useBulkActions(bar)
  return (
    <>
      <div className="absolute inset-x-0 bottom-6 z-10 flex justify-center px-4">
        <div className="flex max-w-full items-center gap-1 rounded-xl border border-line bg-surface p-1.5 ps-3 shadow-[0_8px_24px_rgba(20,20,30,0.12)]">
          <span className="me-2 flex shrink-0 items-center gap-1.5 text-ui text-ink-3">
            <span className="rounded-md bg-brand px-1.5 font-mono text-meta text-on-brand">
              {format.number(bar.cardIds.length)}
            </span>
            {t('browse.selectedShort')}
          </span>
          {main.map((action) => (
            <Button
              key={action.key}
              variant="ghost"
              size="sm"
              className={cn('h-8 text-ui', action.tone)}
              onClick={action.run}
            >
              {action.label}
            </Button>
          ))}
          <MoreActionsMenu
            actions={more}
            trigger={
              <Button variant="ghost" size="sm" className="h-8 text-ui">
                {t('browse.more')}
                <ChevronDown className="size-3.5" />
              </Button>
            }
          />
          <Button
            variant="ghost"
            size="sm"
            className={cn('h-8 text-ui', deleting.tone)}
            onClick={deleting.run}
          >
            {deleting.label}
          </Button>
          <IconButton
            label={t('browse.clearSelection')}
            size="sm"
            inkOnHover
            className="ms-1"
            onClick={() => run('ui.browse.selection.clear')}
          >
            <X />
          </IconButton>
        </div>
      </div>
      <BulkDialogs bar={bar} />
    </>
  )
}
