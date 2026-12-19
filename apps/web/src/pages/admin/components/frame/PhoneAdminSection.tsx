import type { AdminTab } from '@keiko/commands'
import type { ReactNode } from 'react'
import { Page } from '@/shared/ui/page/Page'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { sectionTitles } from '../../lib/sections'

export function PhoneAdminSection({ tab, children }: { tab: AdminTab; children: ReactNode }) {
  const t = useT()
  const run = useRun()
  return (
    <Page layout="phone" gap="tight" top="bar">
      <PhoneBar
        fullscreen
        title={t(sectionTitles[tab])}
        back={{ label: t('screen.admin'), onBack: () => run('nav.admin.open') }}
      />
      {children}
    </Page>
  )
}
