import { cn } from '@keiko/ui-web/lib/utils'
import { useRun } from '@/shared/hooks/device/useRun'
import type { CommandCall } from '../rows/LinkRow'

export interface MenuEntry {
  key: string
  label: string
  path: string
  command: CommandCall
}

export function SectionMenu({
  label,
  entries,
  current,
}: {
  label: string
  entries: readonly MenuEntry[]
  current: string
}) {
  const run = useRun()
  return (
    <nav aria-label={label} className="flex flex-col gap-0.5">
      {entries.map(({ key, label: title, path, command }) => (
        <a
          key={key}
          href={path}
          aria-current={key === current ? 'page' : undefined}
          className={cn(
            'flex h-9 items-center rounded-nav px-3 text-body text-ink-2 hover:bg-pane',
            key === current && 'bg-surface font-medium text-ink-1 shadow-selected hover:bg-surface',
          )}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
            event.preventDefault()
            const [id, params] = command
            run(id, params)
          }}
        >
          {title}
        </a>
      ))}
    </nav>
  )
}
