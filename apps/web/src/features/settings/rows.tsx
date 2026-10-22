import { cn } from '@keiko/ui-web/lib/utils'
import { createContext, useContext, type ReactNode } from 'react'
import { usePhone } from '@/lib/phone'
import { PageHeader } from '@/components/page/PageHeader'

export const SettingsMenu = createContext<ReactNode>(null)

export function SettingsPage({
  title,
  wide = false,
  children,
}: {
  title: string
  wide?: boolean
  children: ReactNode
}) {
  const phone = usePhone()
  const menu = useContext(SettingsMenu)
  const header = <PageHeader title={title} />
  // Level with the first group on every page, and in view as the page scrolls.
  if (menu && !phone)
    return (
      <div className="flex flex-col gap-7">
        <div className={cn('ps-[232px]', !wide && 'max-w-[992px]')}>{header}</div>
        <div className="flex items-start gap-8">
          <div className="sticky top-7 w-[200px] shrink-0">{menu}</div>
          <div className={cn('flex min-w-0 flex-1 flex-col gap-7', !wide && 'max-w-reading')}>
            {children}
          </div>
        </div>
      </div>
    )
  return (
    <div className={cn('flex flex-col gap-7', !wide && 'max-w-reading')}>
      {!phone && header}
      {children}
    </div>
  )
}
