import type { CommandListItem } from '@keiko/commands'
import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { Pencil, RotateCcw } from 'lucide-react'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { IconButton } from '@/components/buttons/IconButton'
import { Pill } from '@/components/controls/Pill'
import { FormError } from '@/components/forms/FormError'
import { ItemRow } from '@/components/rows/ItemRow'

/** One command and its keys: record new ones, or reset keys the user changed. */
export function ShortcutRow({
  command,
  title,
  custom,
  recording,
  refusal,
  onRecord,
}: {
  command: CommandListItem
  title: string
  custom: boolean
  recording: boolean
  refusal: string | undefined
  onRecord: () => void
}) {
  const t = useT()
  const run = useRun()
  return (
    <ItemRow
      density="compact"
      title={title}
      badge={custom && <Pill tone="brand">{t('shortcuts.custom')}</Pill>}
      meta={refusal && <FormError>{refusal}</FormError>}
      end={
        <span className="flex items-center gap-1.5">
          {recording ? (
            <span className="rounded-md border border-dashed border-brand px-2 py-0.5 text-meta text-brand-text">
              {t('shortcuts.pressKeys')}
            </span>
          ) : (
            <Shortcut keys={command.keys!} />
          )}
          {custom && (
            <IconButton
              label={t('shortcuts.reset', { command: title })}
              size="sm"
              inkOnHover
              onClick={() => run('shortcut.reset', { commandId: command.id })}
            >
              <RotateCcw className="size-3.5" />
            </IconButton>
          )}
          <IconButton
            label={t('shortcuts.record', { command: title })}
            size="sm"
            inkOnHover
            pressed={recording}
            onClick={onRecord}
          >
            <Pencil className="size-3.5" />
          </IconButton>
        </span>
      }
    />
  )
}
