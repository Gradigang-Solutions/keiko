import type { SettingsSection } from '@keiko/commands'
import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n/useT'
import { Page } from '@/components/page/Page'
import { PageHeader } from '@/components/page/PageHeader'
import { sectionTitle } from './sections'

/**
 * A settings section on a wide screen: its title, the menu beside the reading column. Without a
 * menu the section takes the full width (the AI log).
 */
export function SettingsFrame({
  section,
  menu,
  children,
}: {
  section: SettingsSection
  menu?: ReactNode
  children: ReactNode
}) {
  const t = useT()
  const header = <PageHeader title={t(sectionTitle(section))} />
  if (!menu)
    return (
      <Page layout="wide" className="max-w-none">
        <div className="flex flex-col gap-7">
          {header}
          {children}
        </div>
      </Page>
    )
  // Level with the first group on every page, and in view as the page scrolls.
  return (
    <Page layout="wide">
      <div className="flex flex-col gap-7">
        <div className="max-w-[992px] ps-[232px]">{header}</div>
        <div className="flex items-start gap-8">
          <div className="sticky top-7 w-[200px] shrink-0">{menu}</div>
          <div className="flex max-w-reading min-w-0 flex-1 flex-col gap-7">{children}</div>
        </div>
      </div>
    </Page>
  )
}
