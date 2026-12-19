import type { SettingsSection } from '@keiko/commands'
import { SectionMenu } from '@/shared/ui/page/SectionMenu'
import { useT } from '@/shared/hooks/i18n/useT'
import { pathOf } from '@/shared/lib/screen/pathOf'
import { menuSections } from '../../lib/sections'

export function SettingsMenu({ current }: { current: SettingsSection }) {
  const t = useT()
  return (
    <SectionMenu
      label={t('screen.settings')}
      current={current}
      entries={menuSections.map(({ section, title }) => ({
        key: section,
        label: t(title),
        path: pathOf({ screen: 'settings', section }),
        command: ['nav.settings.open', { section }],
      }))}
    />
  )
}
