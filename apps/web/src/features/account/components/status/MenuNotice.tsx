import { DropdownMenuItem, DropdownMenuLabel } from '@keiko/ui-web/components/dropdown-menu'
import { cn } from '@keiko/ui-web/lib/utils'
import type { MenuAction } from './AccountMenu'
import { MenuIcon } from './MenuIcon'

export interface MenuMessage {
  title: string
  body: string
  action: MenuAction | null
}

export function MenuNotice({ message, warn }: { message: MenuMessage; warn: boolean }) {
  const { title, body, action } = message
  return (
    <>
      <DropdownMenuLabel className="text-caption font-normal text-ink-3">
        <span className={cn('block text-ui font-medium', warn ? 'text-amber' : 'text-ink-1')}>
          {title}
        </span>
        <span className="block">{body}</span>
      </DropdownMenuLabel>
      {action && (
        <DropdownMenuItem onSelect={action.run}>
          <MenuIcon icon={action.icon} />
          {action.label}
        </DropdownMenuItem>
      )}
    </>
  )
}
