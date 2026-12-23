import { DropdownMenuItem, DropdownMenuLabel } from '@keiko/ui-web/components/dropdown-menu'
import { cn } from '@keiko/ui-web/lib/utils'
import type { VersionMessage } from '../../hooks/useVersionMessage'
import { MenuIcon } from './MenuIcon'

export function VersionNotice({ message, warn }: { message: VersionMessage; warn: boolean }) {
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
