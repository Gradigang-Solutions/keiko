import { adminTabs, type AdminTab } from '@keiko/commands'
import { SectionMenu } from '@/shared/ui/page/SectionMenu'
import { useT } from '@/shared/hooks/i18n/useT'
import { pathOf } from '@/shared/lib/screen/pathOf'
import { sectionTitles } from '../../lib/sections'

export function AdminMenu({ current }: { current: AdminTab }) {
  const t = useT()
  return (
    <SectionMenu
      label={t('screen.admin')}
      current={current}
      entries={adminTabs.map((tab) => ({
        key: tab,
        label: t(sectionTitles[tab]),
        path: pathOf({ screen: 'admin', tab }),
        command: ['nav.admin.open', { tab }],
      }))}
    />
  )
}
