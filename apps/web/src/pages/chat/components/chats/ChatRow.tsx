import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { cn } from '@keiko/ui-web/lib/utils'
import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { composing } from '@/shared/lib/composing'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'

export interface ChatSummary {
  id: string
  title: string
  updatedAt: number
}

export function ChatRow({ chat, current }: { chat: ChatSummary; current: boolean }) {
  const t = useT()
  const format = useFormat()
  const phone = usePhone()
  const run = useRun()
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState(chat.title)
  const save = () => {
    setRenaming(false)
    const next = title.trim()
    if (!next || next === chat.title) return setTitle(chat.title)
    run('ai.chat.rename', { chatId: chat.id, title: next })
  }
  if (renaming) {
    return (
      <input
        autoFocus
        dir="auto"
        value={title}
        aria-label={t('ask.rename')}
        className="h-8 rounded-md border border-brand bg-surface px-2.5 text-ui"
        onChange={(event) => setTitle(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (composing(event)) return
          if (event.key === 'Enter') save()
          if (event.key === 'Escape') {
            setTitle(chat.title)
            setRenaming(false)
          }
        }}
      />
    )
  }
  return (
    <div
      className={cn(
        'group flex items-center gap-1 rounded-md pe-1 hover:bg-pane',
        current && 'bg-surface shadow-selected hover:bg-surface',
        phone && 'border-b border-line-soft rounded-none py-1',
      )}
    >
      <a
        href={`/ai/${encodeURIComponent(chat.id)}`}
        aria-current={current ? 'page' : undefined}
        className={cn(
          'flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-ui text-ink-1',
          phone && 'text-lead',
        )}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
          event.preventDefault()
          run('nav.ai.open', { chatId: chat.id })
        }}
      >
        <span dir="auto" className="min-w-0 flex-1 truncate">
          {chat.title}
        </span>
        {phone && (
          <span className="shrink-0 text-meta text-ink-4">
            {format.date(chat.updatedAt, { hour: 'numeric', minute: '2-digit' })}
          </span>
        )}
      </a>
      <ChatMenu chat={chat} onRename={() => setRenaming(true)} />
    </div>
  )
}

function ChatMenu({ chat, onRename }: { chat: ChatSummary; onRename: () => void }) {
  const t = useT()
  const { bus } = useDevice()
  const [deleting, setDeleting] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            label={t('ask.chatMenu')}
            size="sm"
            inkOnHover
            reveal="hover"
            className="data-[state=open]:opacity-100"
          >
            <MoreHorizontal />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onRename}>
            <Pencil />
            {t('ask.rename')}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
            <Trash2 />
            {t('ask.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Confirm
        open={deleting}
        onOpenChange={setDeleting}
        title={t('ask.deleteTitle')}
        body={t('ask.deleteBody')}
        action={t('ask.delete')}
        destructive
        onConfirm={() =>
          void bus
            .execute('ai.chat.delete', { chatId: chat.id }, { confirmed: true })
            .then(() => bus.execute('nav.ai.open', { chatId: crypto.randomUUID() }))
            .catch((error: unknown) => reportFailure(t, error))
        }
      />
    </>
  )
}
