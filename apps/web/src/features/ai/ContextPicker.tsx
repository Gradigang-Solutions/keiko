import type { ContextItem } from '@keiko/commands'
import { Popover, PopoverContent, PopoverTrigger } from '@keiko/ui-web/components/popover'
import { FileText, Layers, Play, Plus, Rows3, Tag } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { questionOf } from '@/lib/cards'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePages, useQuery } from '@/lib/read'

/** What the AI can be pointed at (a file is attached with 📎 instead). */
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
      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-[13px] text-ink-2 hover:bg-pane [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-ink-4"
      onClick={onPick}
    >
      {icon}
      <span dir="auto" className="min-w-0 truncate">
        {children}
      </span>
    </button>
  )
}

/**
 * The search behind + Context (09 §7): decks, topics, material and cards, and the latest review
 * session, each picked as a chip that points the AI at it. In a popover on a desktop, in the
 * composer's sheet on a phone.
 */
export function ContextSearch({ onPick }: { onPick: (item: Pointer) => void }) {
  const t = useT()
  const format = useFormat()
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
      <input
        autoFocus
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={t('ask.contextSearch')}
        className="mb-1 h-8 w-full rounded-md border border-line bg-surface px-2.5 text-[13px] outline-none focus:border-brand max-sm:h-10 max-sm:text-[15px]"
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
            <span className="font-mono text-[12.5px]">{topic.path}</span>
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
            0 && <p className="px-2.5 py-2 text-[13px] text-ink-4">{t('ask.contextNone')}</p>}
      </div>
    </>
  )
}

/** + Context (09 §7) on a desktop: the search in a popover. */
export function ContextPicker({ onPick }: { onPick: (item: Pointer) => void }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="flex h-7 items-center gap-1 rounded-md px-1.5 text-[13px] text-ink-3 hover:bg-pane hover:text-ink-1">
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
