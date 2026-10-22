import type { MessageKey } from '@keiko/i18n'
import { cn } from '@keiko/ui-web/lib/utils'
import { SquarePen } from 'lucide-react'
import { useRef, useState } from 'react'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { FilterField } from '@/shared/ui/forms/FilterField'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { ChatRow, type ChatSummary } from './ChatRow'

const DAY_MS = 24 * 60 * 60 * 1000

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

export function ChatList({
  currentId,
  className,
}: {
  currentId: string | null
  className?: string
}) {
  const t = useT()
  const run = useRun()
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
          onClick={() => run('nav.ai.open', { chatId: crypto.randomUUID() })}
          className="-mb-1 flex h-8 shrink-0 items-center gap-2 rounded-md px-2.5 text-ui font-medium text-ink-1 hover:bg-pane"
        >
          <SquarePen className="size-3.5 text-ink-3" />
          {t('ask.newChat')}
        </button>
      )}
      <FilterField
        size="sm"
        inputRef={input}
        value={filter}
        label={t('ask.filter')}
        placeholder={t('ask.filter')}
        onChange={setFilter}
        onKeyDown={(event) => event.key === 'Escape' && input.current?.blur()}
      />
      {chats && shown.length === 0 && (
        <EmptyNote align="start" className="px-2.5">
          {t(needle ? 'ask.noMatch' : 'ask.noChats')}
        </EmptyNote>
      )}
      {groupsOf(shown, now).map((group) => (
        <section key={group.title} className="flex flex-col gap-px">
          <h3 className="px-2.5 pb-1 text-caption font-medium tracking-caps text-ink-4 uppercase">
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
