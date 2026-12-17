import type { ReactNode } from 'react'
import { Page } from '@/shared/ui/page/Page'

export function SettingsFrame({ menu, children }: { menu?: ReactNode; children: ReactNode }) {
  if (!menu)
    return (
      <Page layout="wide" className="max-w-none">
        <div className="flex flex-col gap-7">{children}</div>
      </Page>
    )
  return (
    <Page layout="wide">
      <div className="flex items-start gap-8">
        <div className="sticky top-7 w-[200px] shrink-0">{menu}</div>
        <div className="flex max-w-reading min-w-0 flex-1 flex-col gap-7">{children}</div>
      </div>
    </Page>
  )
}
