import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n/useT'
import { ListRow } from '@/components/rows/ListRow'
import type { Own, SetStudySetting, StudyKey } from './settingsDraft'

/** A study setting's row: its label, "inherited" or "use inherited", then its editor. */
export function StudySettingRow({
  name,
  label,
  own,
  onSet,
  children,
}: {
  name: StudyKey
  label: string
  own: Own
  onSet: SetStudySetting
  children: ReactNode
}) {
  const t = useT()
  const inherited = own[name] === null || own[name] === undefined
  return (
    <ListRow className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
      <span className="text-ui text-ink-2">{label}</span>
      <span className="ms-auto flex items-center gap-2">
        {inherited ? (
          <span className="text-caption text-ink-4">{t('settings.inherited')}</span>
        ) : (
          <button
            type="button"
            className="text-caption text-brand-text hover:underline"
            onClick={() => onSet(name, null)}
          >
            {t('settings.useInherited')}
          </button>
        )}
        {children}
      </span>
    </ListRow>
  )
}
