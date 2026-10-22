import { Switch } from '@keiko/ui-web/components/switch'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { SettingRow } from '@/components/settings/SettingRow'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useNoteTypeDraft } from '../NoteTypeDraft'

const keys = ['paper', 'text', 'drawings'] as const

/** Whether the type's cards take the theme's paper, text and drawing colours. */
export function ColorsSection() {
  const t = useT()
  const run = useRun()
  const { type } = useNoteTypeDraft()
  const colors = type.colors ?? {}
  return (
    <SettingsGroup title={t('noteTypes.colors')} caption={t('noteTypes.colorsCaption')}>
      {keys.map((key) => (
        <SettingRow
          key={key}
          label={t(`noteTypes.colors.${key}`)}
          description={t(`noteTypes.colors.${key}Body`)}
          htmlFor={`colors-${key}`}
        >
          <Switch
            id={`colors-${key}`}
            checked={colors[key] !== false}
            onCheckedChange={(on) =>
              run('noteType.update', { noteTypeId: type.id, colors: { [key]: on } })
            }
          />
        </SettingRow>
      ))}
    </SettingsGroup>
  )
}
