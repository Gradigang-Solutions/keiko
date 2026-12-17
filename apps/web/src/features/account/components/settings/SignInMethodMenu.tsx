import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { useT } from '@/shared/hooks/i18n/useT'
import { IconButton } from '@/shared/ui/buttons/IconButton'

export function SignInMethodMenu({
  onRename,
  onRemove,
}: {
  onRename: (() => void) | undefined
  onRemove: (() => void) | undefined
}) {
  const t = useT()
  if (!onRename && !onRemove) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={t('settings.signInMenu')} inkOnHover>
          <MoreHorizontal />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onRename && (
          <DropdownMenuItem onSelect={onRename}>
            <Pencil />
            {t('settings.rename')}
          </DropdownMenuItem>
        )}
        {onRemove && (
          <DropdownMenuItem variant="destructive" onSelect={onRemove}>
            <Trash2 />
            {t('settings.remove')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
