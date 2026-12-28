import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { ListRow } from '@/shared/ui/rows/ListRow'
import type { Inherited, Own, SetStudySetting, StudyKey } from '../../lib/settingsDraft'

export interface StudyRows {
  own: Own
  inherited: Inherited
  edits: Record<string, unknown>
  onSet: SetStudySetting
}

export function StudySettingRow({
  name,
  label,
  own,
  inherited,
  edits,
  inheritedText,
  note,
  onSet,
  children,
}: StudyRows & {
  name: StudyKey
  label: string
  inheritedText?: string
  note?: ReactNode
  children: ReactNode
}) {
  const t = useT()
  const inherits = own[name] == null
  const { from } = inherited
  return (
    <ListRow
      className={cn(
        'flex flex-col items-start gap-1 px-3.5 py-2.5 transition-colors',
        name in edits && 'bg-warn-tint',
      )}
    >
      <span className="flex w-full flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-ui text-ink-1">{label}</span>
        <span
          className={cn(
            'ms-auto',
            inherits
              ? '[&_[data-slot=select-trigger]]:border-dashed [&_[data-slot=select-trigger]]:text-ink-4 [&_input]:border-dashed [&_input]:text-ink-4'
              : '[&_[data-slot=select-trigger]]:font-medium [&_input]:font-medium',
          )}
        >
          {children}
        </span>
      </span>
      {note}
      {inherits ? (
        <span className="text-meta text-ink-4">{t('settings.sameAs', { from })}</span>
      ) : (
        <Button variant="outline" size="sm" className="text-ui" onClick={() => onSet(name, null)}>
          <RotateCcw className="size-3" />
          {inheritedText === undefined
            ? t('settings.reset', { from })
            : t('settings.resetTo', { from, value: inheritedText })}
        </Button>
      )}
    </ListRow>
  )
}
