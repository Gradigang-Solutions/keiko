import type { SettingsSection } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { Page } from '@/shared/ui/page/Page'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { sectionBack, sectionTitle } from '../../lib/sections'

export function PhoneSettingsSection({
  section,
  children,
}: {
  section: SettingsSection
  children: ReactNode
}) {
  const t = useT()
  const run = useRun()
  const back = sectionBack(section)
  return (
    <Page layout="phone" gap="tight" top="bar">
      <PhoneBar
        back={{
          label: t(back.label),
          onBack: () =>
            run('nav.settings.open', back.section ? { section: back.section } : undefined),
        }}
      />
      <PageHeader title={t(sectionTitle(section))} />
      <div className={cn('flex flex-col gap-7', section !== 'aiLog' && 'max-w-reading')}>
        {children}
      </div>
    </Page>
  )
}
