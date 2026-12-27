import { cn } from '@keiko/ui-web/lib/utils'
import { useRun } from '@/shared/hooks/device/useRun'
import { CommandLink } from '../nav/CommandLink'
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
        <CommandLink
          key={key}
          href={path}
          current={key === current}
          run={() => {
            const [id, params] = command
            run(id, params)
          }}
          className={cn(
            'flex h-9 items-center rounded-nav px-3 text-body text-ink-2 hover:bg-pane',
            key === current && 'bg-surface font-medium text-ink-1 shadow-selected hover:bg-surface',
          )}
        >
          {title}
        </CommandLink>
      ))}
    </nav>
  )
}
