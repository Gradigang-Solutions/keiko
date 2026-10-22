import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import type { ReactNode } from 'react'
import type { BulkAction } from './useBulkActions'

/** The bulk actions that don't fit on the bar, opened from `trigger`. */
export function MoreActionsMenu({
  actions,
  trigger,
}: {
  actions: readonly BulkAction[]
  trigger: ReactNode
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="center" side="top" className="min-w-52">
        {actions.map((action) => (
          <DropdownMenuItem
            key={action.key}
            disabled={action.off !== undefined}
            className="flex-col items-start gap-0.5"
            onSelect={action.run}
          >
            {action.label}
            {action.off && <span className="max-w-60 text-meta text-ink-4">{action.off}</span>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
