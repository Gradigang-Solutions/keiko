import { browseColumns } from '@keiko/commands'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Settings2 } from 'lucide-react'
import { useT } from '@/shared/hooks/i18n/useT'
import { saveView } from '@/shared/lib/screen/views'
import { useView } from '@/shared/hooks/screen/useView'
import { IconButton } from '@/shared/ui/buttons/IconButton'

export function ColumnsMenu() {
  const t = useT()
  const columns = useView('browse.columns')
  const shown = new Set(columns)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={t('browse.columns')} size="sm">
          <Settings2 />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {browseColumns.map((column) => (
          <DropdownMenuCheckboxItem
            key={column}
            checked={shown.has(column)}
            disabled={column === 'front'}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(on) =>
              saveView(
                'browse.columns',
                on
                  ? browseColumns.filter((c) => c === column || shown.has(c))
                  : columns.filter((c) => c !== column),
              )
            }
          >
            {t(`browse.column.${column}`)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
