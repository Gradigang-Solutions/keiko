import { normalizeTopicPath } from '@keiko/core'
import { Popover, PopoverAnchor, PopoverContent } from '@keiko/ui-web/components/popover'
import { cn } from '@keiko/ui-web/lib/utils'
import { X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { composing } from '@/shared/lib/composing'
import { optionId } from '@/shared/lib/launcherKeys'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { FormField } from '@/shared/ui/forms/FormField'

export function TopicsInput({
  label,
  value,
  onChange,
}: {
  label: string
  value: readonly string[]
  onChange: (paths: string[]) => void
}) {
  const t = useT()
  const listId = useId()
  const topics = useQuery('topic.list', { sort: 'name' })
  const known = new Set((topics ?? []).map((topic) => topic.path))
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const needle = text.trim().toLowerCase()
  const chosen = new Set(value)
  const suggestions = needle
    ? (topics ?? [])
        .filter((topic) => topic.path.includes(needle) && !chosen.has(topic.path))
        .slice(0, 8)
    : []
  const add = (path: string) => {
    const normal = normalizeTopicPath(path)
    if (normal && !chosen.has(normal)) onChange([...value, normal])
    setText('')
    setActive(0)
  }
  const typed = needle ? normalizeTopicPath(needle) : null

  return (
    <FormField label={label} htmlFor={`${listId}-input`}>
      <Popover sheet={false} open={open && suggestions.length > 0} onOpenChange={setOpen}>
        <PopoverAnchor asChild>
          <div
            className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-1.5 focus-within:border-brand/60"
            onClick={() => input.current?.focus()}
          >
            {value.map((path) => (
              <span
                key={path}
                dir="auto"
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-meta',
                  known.has(path)
                    ? 'bg-pane text-ink-2'
                    : 'border border-dashed border-brand/50 text-brand-text',
                )}
              >
                {path}
                <button
                  type="button"
                  aria-label={t('topics.remove', { topic: path })}
                  className="text-ink-4 hover:text-ink-1"
                  onClick={() => onChange(value.filter((p) => p !== path))}
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
            <input
              ref={input}
              id={`${listId}-input`}
              dir="auto"
              role="combobox"
              aria-expanded={open && suggestions.length > 0}
              aria-controls={listId}
              aria-activedescendant={
                open && suggestions[active] ? optionId(listId, active) : undefined
              }
              aria-invalid={typed === null && needle !== ''}
              value={text}
              placeholder={value.length === 0 ? t('topics.placeholder') : undefined}
              className="min-w-[120px] flex-1 bg-transparent font-mono text-ui outline-none placeholder:font-sans placeholder:text-ink-4"
              onChange={(event) => {
                setText(event.target.value)
                setActive(0)
                setOpen(true)
              }}
              onKeyDown={(event) => {
                if (composing(event)) return
                if (event.key === 'ArrowDown' && suggestions.length > 0) {
                  event.preventDefault()
                  setActive((i) => Math.min(suggestions.length - 1, i + 1))
                } else if (event.key === 'ArrowUp' && suggestions.length > 0) {
                  event.preventDefault()
                  setActive((i) => Math.max(0, i - 1))
                } else if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey && needle) {
                  event.preventDefault()
                  add(suggestions[active]?.path ?? needle)
                } else if (event.key === 'Backspace' && !text && value.length > 0) {
                  onChange(value.slice(0, -1))
                }
              }}
              onBlur={() => setOpen(false)}
            />
          </div>
        </PopoverAnchor>
        <PopoverContent
          align="start"
          className="w-(--radix-popover-trigger-width) p-1"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <ul id={listId} role="listbox" aria-label={label}>
            {suggestions.map((topic, i) => (
              <li
                key={topic.id}
                id={optionId(listId, i)}
                role="option"
                aria-selected={i === active}
                dir="auto"
                className={cn(
                  'cursor-pointer rounded-sm px-2 py-1.5 font-mono text-ui max-sm:py-3 max-sm:text-body',
                  i === active && 'bg-pane',
                )}
                onMouseDown={(event) => {
                  event.preventDefault()
                  add(topic.path)
                }}
              >
                {topic.path}
                <span className="ms-2 font-sans text-caption text-ink-4">
                  {t('home.cards', { count: topic.cards })}
                </span>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </FormField>
  )
}
