import type { SettingsSection } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { PhoneBar } from '@/components/phoneBar/PhoneBar'
import { Page } from '@/components/page/Page'
import { PageHeader } from '@/components/page/PageHeader'
import { sectionBack, sectionTitle } from './sections'

/** A settings section on phone: the back bar, its title, then its body. */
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
