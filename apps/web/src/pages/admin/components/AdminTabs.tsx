import { adminTabs, type AdminTab } from '@keiko/commands'
import { Segmented } from '@/shared/ui/controls/Segmented'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

const labels = {
  overview: 'admin.tab.overview',
  accounts: 'admin.tab.accounts',
  registration: 'admin.tab.registration',
  server: 'admin.tab.server',
} as const

export function AdminTabs({ tab }: { tab: string | undefined }) {
  const t = useT()
  const run = useRun()
  const current = adminTabs.find((name) => name === tab) ?? 'overview'
  return (
    <Segmented<AdminTab>
      label={t('screen.admin')}
      value={current}
      options={adminTabs.map((value) => ({ value, label: t(labels[value]) }))}
      onChange={(value) => run('nav.admin.open', { tab: value })}
    />
  )
}
