import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { cn } from '@keiko/ui-web/lib/utils'
import { MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { IconButton } from '@/components/buttons/IconButton'
import { TextLink } from '@/components/buttons/TextLink'
import { useNoteTypeDraft } from '../NoteTypeDraft'
import { TemplateDialog, type TemplateDialogKind } from './TemplateDialog'

/** The note type's cards as tabs, with Add card and the chosen card's menu. */
export function TemplateTabs() {
  const t = useT()
  const { type, active, selectTemplate } = useNoteTypeDraft()
  const [dialog, setDialog] = useState<TemplateDialogKind | null>(null)
  return (
    <>
      <div className="flex items-center gap-4 overflow-x-auto border-b border-line-soft px-4 sm:px-5">
        {type.templates.map((template, i) => (
          <button
            key={template.id}
            type="button"
            className={cn(
              'flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-body',
              template.id === active.id
                ? 'border-brand font-medium text-ink-1'
                : 'border-transparent text-ink-3 hover:text-ink-1',
            )}
            onClick={() => selectTemplate(template.id)}
          >
            <span className="font-mono text-micro text-ink-4">{i + 1}</span>
            <span dir="auto">{template.name}</span>
          </button>
        ))}
        {type.kind === 'normal' && (
          <TextLink className="shrink-0" onClick={() => setDialog({ kind: 'addCard' })}>
            <Plus />
            {t('noteTypes.addCard')}
          </TextLink>
        )}
        <span className="ms-auto" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label={t('noteTypes.cardMenu')} size="lg" tone="normal">
              <MoreHorizontal />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={() => setDialog({ kind: 'renameCard', templateId: active.id })}
            >
              <Pencil />
              {t('noteTypes.renameCard')}
            </DropdownMenuItem>
            {type.templates.length > 1 && (
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setDialog({ kind: 'removeCard', templateId: active.id })}
              >
                <Trash2 />
                {t('noteTypes.removeCard')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {dialog && <TemplateDialog dialog={dialog} onClose={() => setDialog(null)} />}
    </>
  )
}
