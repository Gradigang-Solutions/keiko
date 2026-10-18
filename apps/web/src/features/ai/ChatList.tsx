import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@keiko/ui-web/components/alert-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import type { MessageKey } from '@keiko/i18n'
import { cn } from 'cn'
import { MoreHorizontal, Pencil, Search, SquarePen, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useMinute, useQuery } from '@/lib/read'

export interface ChatSummary {
  id: string
  title: string
  updatedAt: number
}

const DAY_MS = 24 * 60 * 60 * 1000

/** The groups of the list (09 §3): today, this week, earlier. */
function groupsOf(chats: readonly ChatSummary[], now: number) {
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  const groups: { title: MessageKey; chats: ChatSummary[] }[] = [
    { title: 'ask.today', chats: [] },
    { title: 'ask.thisWeek', chats: [] },
    { title: 'ask.earlier', chats: [] },
  ]
  for (const chat of chats) {
    const group = chat.updatedAt >= midnight ? 0 : chat.updatedAt >= midnight - 6 * DAY_MS ? 1 : 2
    groups[group]!.chats.push(chat)
  }
  return groups.filter((group) => group.chats.length > 0)
}

/** Rename (in place) and Delete, from a chat's ⋯. */
function ChatMenu({ chat, onRename }: { chat: ChatSummary; onRename: () => void }) {
  const t = useT()
  const { bus } = useDevice()
  const [deleting, setDeleting] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t('ask.chatMenu')}
          className="flex size-6 shrink-0 items-center justify-center rounded text-ink-4 opacity-0 group-hover:opacity-100 hover:text-ink-1 focus-visible:opacity-100 data-[state=open]:opacity-100 max-sm:opacity-100"
        >
          <MoreHorizontal className="size-4" />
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
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('ask.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('ask.deleteBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red text-on-red hover:bg-red/90"
              onClick={() =>
                void bus
                  .execute('ai.chat.delete', { chatId: chat.id }, { confirmed: true })
                  .then(() => bus.execute('nav.ai.open', { chatId: crypto.randomUUID() }))
                  .catch((error: unknown) => reportFailure(t, error))
              }
            >
              {t('ask.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function ChatRow({ chat, current }: { chat: ChatSummary; current: boolean }) {
  const t = useT()
  const format = useFormat()
  const phone = usePhone()
  const { bus } = useDevice()
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState(chat.title)
  const save = () => {
    setRenaming(false)
    const next = title.trim()
    if (!next || next === chat.title) return setTitle(chat.title)
    void bus
      .execute('ai.chat.rename', { chatId: chat.id, title: next })
      .catch((error: unknown) => reportFailure(t, error))
  }
  if (renaming) {
    return (
      <input
        autoFocus
        dir="auto"
        value={title}
        aria-label={t('ask.rename')}
        className="h-8 rounded-md border border-brand bg-surface px-2.5 text-[13px]"
        onChange={(event) => setTitle(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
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
        current &&
          'bg-surface shadow-[0_0_0_1px_var(--line),0_1px_2px_rgba(20,20,30,0.04)] hover:bg-surface',
        phone && 'border-b border-line-soft rounded-none py-1',
      )}
    >
      <a
        href={`/ai/${encodeURIComponent(chat.id)}`}
        aria-current={current ? 'page' : undefined}
        className={cn(
          'flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-[13px] text-ink-1',
          phone && 'text-[15px]',
        )}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
          event.preventDefault()
          void bus.execute('nav.ai.open', { chatId: chat.id }).catch(console.error)
        }}
      >
        <span dir="auto" className="min-w-0 flex-1 truncate">
          {chat.title}
        </span>
        {phone && (
          <span className="shrink-0 text-[12px] text-ink-4">
            {format.date(chat.updatedAt, { hour: 'numeric', minute: '2-digit' })}
          </span>
        )}
      </a>
      <ChatMenu chat={chat} onRename={() => setRenaming(true)} />
    </div>
  )
}

/** The chats (09 §3, M12a): New chat (beside the title on a phone), "Filter chats…", then Today, This week and Earlier. */
export function ChatList({
  currentId,
  className,
}: {
  currentId: string | null
  className?: string
}) {
  const t = useT()
  const { bus } = useDevice()
  const phone = usePhone()
  const chats = useQuery('ai.chat.list', undefined)
  const now = useMinute() * 60_000
  const [filter, setFilter] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const needle = filter.trim().toLowerCase()
  const shown = (chats ?? []).filter((chat) => chat.title.toLowerCase().includes(needle))
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {!phone && (
        <button
          type="button"
          // A chat of its own: Ask AI alone reopens the last one.
          onClick={() =>
            void bus.execute('nav.ai.open', { chatId: crypto.randomUUID() }).catch(console.error)
          }
          className="-mb-1 flex h-8 shrink-0 items-center gap-2 rounded-md px-2.5 text-[13px] font-medium text-ink-1 hover:bg-pane"
        >
          <SquarePen className="size-3.5 text-ink-3" />
          {t('ask.newChat')}
        </button>
      )}
      <label className="flex h-8 shrink-0 items-center gap-2 rounded-md border border-line bg-surface px-2.5 text-[13px]">
        <Search className="size-3.5 shrink-0 text-ink-4" />
        <input
          ref={input}
          value={filter}
          placeholder={t('ask.filter')}
          aria-label={t('ask.filter')}
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink-4"
          onChange={(event) => setFilter(event.target.value)}
          onKeyDown={(event) => event.key === 'Escape' && input.current?.blur()}
        />
      </label>
      {chats && shown.length === 0 && (
        <p className="px-2.5 text-[13px] text-ink-4">{t(needle ? 'ask.noMatch' : 'ask.noChats')}</p>
      )}
      {groupsOf(shown, now).map((group) => (
        <section key={group.title} className="flex flex-col gap-px">
          <h3 className="px-2.5 pb-1 text-[11px] font-medium tracking-[0.04em] text-ink-4 uppercase">
            {t(group.title)}
          </h3>
          {group.chats.map((chat) => (
            <ChatRow key={chat.id} chat={chat} current={chat.id === currentId} />
          ))}
        </section>
      ))}
    </div>
  )
}
