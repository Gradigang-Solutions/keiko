import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Input } from '@keiko/ui-web/components/input'
import { toast } from '@keiko/ui-web/components/sonner'
import { MoreHorizontal } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { FormDialog } from '@/shared/ui/dialogs/FormDialog'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import type { MaterialItem } from '@/features/material'

export function MaterialMenu({ item }: { item: MaterialItem }) {
  const t = useT()
  const { bus } = useDevice()
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState(item.title)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            label={t('material.actions', { title: item.title })}
            size="sm"
            inkOnHover
            onClick={(event) => event.stopPropagation()}
          >
            <MoreHorizontal />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
          <DropdownMenuItem onSelect={() => setRenaming(true)}>
            {t('material.rename')}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-red"
            onSelect={() =>
              void bus
                .execute('topic.material.remove', { materialId: item.id }, { confirmed: true })
                .then(() => toast(t('material.removed', { title: item.title })))
                .catch((error: unknown) => reportFailure(t, error))
            }
          >
            {t('material.remove')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FormDialog
        open={renaming}
        onClose={() => setRenaming(false)}
        onOpen={() => setTitle(item.title)}
        title={t('material.renameTitle')}
        width="sm"
        gap="4"
        submitLabel={t('material.rename')}
        submitDisabled={!title.trim() || title.trim() === item.title}
        onSubmit={() =>
          void bus
            .execute('topic.material.rename', { materialId: item.id, title: title.trim() })
            .then(() => setRenaming(false))
            .catch((error: unknown) => reportFailure(t, error))
        }
      >
        <Input dir="auto" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
      </FormDialog>
    </>
  )
}
