import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { LogoMark } from '@/components/page/LogoMark'

/** The sign-in and connect pages: the mark and title, a card, and what goes under it. */
export function AuthFrame({
  title,
  lead,
  site,
  snug = false,
  below,
  children,
}: {
  title: string
  /** The line under the title. */
  lead?: string
  /** The web address of the app connecting. */
  site?: string | null
  /** Room between the title's lines, for an app's name that may wrap. */
  snug?: boolean
  below?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4 py-12">
      <div className="flex w-full max-w-[440px] flex-col gap-7">
        <div className="flex flex-col items-center gap-4 text-center">
          <LogoMark size="lg" />
          <h1
            className={cn(
              'font-serif text-page-title tracking-display',
              snug ? 'leading-[1.15]' : 'leading-[1.1]',
            )}
          >
            {title}
          </h1>
          {lead && <p className="text-lead text-ink-3">{lead}</p>}
          {site && (
            <p dir="ltr" className="text-ui text-ink-4">
              {site}
            </p>
          )}
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5.5 shadow-float">
          {children}
        </div>
        {below}
      </div>
    </div>
  )
}
