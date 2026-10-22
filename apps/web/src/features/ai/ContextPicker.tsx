import type { ContextItem } from '@keiko/commands'
import { Popover, PopoverContent, PopoverTrigger } from '@keiko/ui-web/components/popover'
import { FileText, Layers, Play, Plus, Rows3, Tag } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { FilterField } from '@/components/forms/FilterField'
import { questionOf } from '@/lib/cards'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { usePages, useQuery } from '@/lib/read'

type Pointer = Exclude<ContextItem, { kind: 'file' }>

function Option({
  icon,
  children,
  onPick,
}: {
  icon: ReactNode
  children: ReactNode
  onPick: () => void
}) {
  return (
    <button
      type="button"
      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-ui text-ink-2 hover:bg-pane [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-ink-4"
      onClick={onPick}
    >
      {icon}
      <span dir="auto" className="min-w-0 truncate">
        {children}
      </span>
    </button>
  )
}

export function ContextSearch({ onPick }: { onPick: (item: Pointer) => void }) {
  const t = useT()
  const format = useFormat()
  const phone = usePhone()
  const [text, setText] = useState('')
  const [settled, setSettled] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text.trim()), 150)
    return () => clearTimeout(timer)
  }, [text])
  const results = useQuery('search.results.get', settled ? { query: settled } : null)
  const sessions = usePages('review.session.list', !settled ? {} : null, (page) => page.sessions, {
    pageSize: 1,
  })?.rows
  const pick = (item: Pointer) => {
    onPick(item)
    setText('')
  }
  const latest = sessions?.[0]
  return (
    <>
      <FilterField
        autoFocus
        size={phone ? 'md' : 'sm'}
        value={text}
        label={t('ask.contextSearch')}
        placeholder={t('ask.contextSearch')}
        onChange={setText}
        className="mb-1"
      />
      <div className="flex max-h-72 flex-col overflow-y-auto max-sm:max-h-[50dvh]">
        {!settled && latest && (
          <Option
            icon={<Play />}
            onPick={() =>
              pick({
                kind: 'session',
                id: latest.id,
                label: t('ask.sessionLabel', {
                  when: format.date(latest.startedAt, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                }),
              })
            }
          >
            {t('ask.latestSession')}
          </Option>
        )}
        {results?.decks.map((deck) => (
          <Option
            key={deck.id}
            icon={<Layers />}
            onPick={() => pick({ kind: 'deck', id: deck.id, label: deck.name })}
          >
            {deck.path}
          </Option>
        ))}
        {results?.topics.map((topic) => (
          <Option
            key={topic.id}
            icon={<Tag />}
            onPick={() => pick({ kind: 'topic', id: topic.id, label: topic.path })}
          >
            <span className="font-mono text-ui">{topic.path}</span>
          </Option>
        ))}
        {results?.material.map((material) => (
          <Option
            key={material.id}
            icon={<FileText />}
            onPick={() => pick({ kind: 'material', id: material.id, label: material.title })}
          >
            {material.title}
          </Option>
        ))}
        {results?.cards.map((card) => (
          <Option
            key={card.id}
            icon={<Rows3 />}
            onPick={() =>
              pick({
                kind: 'cards',
                ids: [card.id],
                label: questionOf(card).slice(0, 80) || card.id,
              })
            }
          >
            {questionOf(card)}
          </Option>
        ))}
        {settled &&
          results &&
          results.decks.length +
            results.topics.length +
            results.material.length +
            results.cards.length ===
            0 && (
            <EmptyNote align="start" className="px-2.5">
              {t('ask.contextNone')}
            </EmptyNote>
          )}
      </div>
    </>
  )
}

export function ContextPicker({ onPick }: { onPick: (item: Pointer) => void }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="flex h-7 items-center gap-1 rounded-md px-1.5 text-ui text-ink-3 hover:bg-pane hover:text-ink-1">
        <Plus className="size-3.5" />
        {t('ask.context')}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-1.5">
        {open && (
          <ContextSearch
            onPick={(item) => {
              onPick(item)
              setOpen(false)
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  )
}
