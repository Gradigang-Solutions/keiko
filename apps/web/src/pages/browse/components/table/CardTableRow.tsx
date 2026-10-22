import type { BrowseColumn } from '@keiko/commands'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/shared/hooks/i18n/useT'
import type { CardSummary } from '@/shared/lib/questionOf'
import { CardCell } from './CardCell'

export function CardTableRow({
  card,
  columns,
  template,
  height,
  top,
  selected,
  active,
  onToggle,
  onActivate,
}: {
  card: CardSummary
  columns: readonly BrowseColumn[]
  template: string
  height: number
  top: number
  selected: boolean
  active: boolean
  onToggle: () => void
  onActivate: () => void
}) {
  const t = useT()
  return (
    <div
      role="row"
      aria-selected={selected}
      className={cn(
        'absolute inset-x-0 grid cursor-pointer items-center gap-3 border-b border-line-soft px-4 text-body',
        selected ? 'bg-brand-soft/60' : 'hover:bg-pane',
        active && 'mark-start',
      )}
      style={{ gridTemplateColumns: template, height, top }}
      onClick={onActivate}
    >
      <Checkbox
        aria-label={t('browse.selectCard')}
        checked={selected}
        onClick={(event) => event.stopPropagation()}
        onCheckedChange={onToggle}
      />
      {columns.map((column) => (
        <div key={column} className="flex min-w-0 items-center">
          <CardCell card={card} column={column} active={active} />
        </div>
      ))}
    </div>
  )
}
