import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { Check, CheckCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { useScreenKeys } from '@/lib/keys/useScreenKeys'
import { FullScreen } from '@/components/page/FullScreen'
import { PageHeader } from '@/components/page/PageHeader'
import { SessionBar } from '../session/SessionBar'

const kinds = {
  complete: {
    icon: <Check className="size-6" />,
    iconTone: 'bg-brand text-on-brand',
    stage: 'pt-8 sm:pt-12',
    column: 'max-w-review gap-5.5',
  },
  caughtUp: {
    icon: <CheckCheck className="size-6" />,
    iconTone: 'bg-brand-soft text-brand-text',
    stage: 'pt-10 sm:pt-[72px]',
    column: 'max-w-[560px] gap-6',
  },
}

/** The end of a session: the bar, then an icon, a big title and its line, the figures, Done on a phone. */
export function DoneScreen({
  kind,
  label,
  preview = false,
  onHome,
  head,
  children,
}: {
  kind: keyof typeof kinds
  label: string | undefined
  preview?: boolean
  onHome: () => void
  /** Nothing below the bar until it is known. */
  head: { title: string; lead: ReactNode } | null
  children?: ReactNode
}) {
  const t = useT()
  const phone = usePhone()
  const style = kinds[kind]
  useScreenKeys('review', { 'review.end': onHome })
  return (
    <FullScreen>
      <SessionBar
        exitLabel={t('review.home')}
        onExit={onHome}
        preview={preview}
        center={
          label && (
            <span dir="auto" className="max-w-xs truncate text-ui text-ink-3">
              {label}
            </span>
          )
        }
      />
      <div
        className={cn(
          'flex flex-1 justify-center overflow-y-auto px-4 pb-safe-page sm:px-6 sm:pb-16',
          style.stage,
        )}
      >
        {head && (
          <div className={cn('flex h-fit w-full flex-col', style.column)}>
            <div className="flex shrink-0 flex-col items-center gap-3 text-center">
              <span
                className={cn(
                  'flex size-[52px] items-center justify-center rounded-full',
                  style.iconTone,
                )}
              >
                {style.icon}
              </span>
              <PageHeader size="display" title={head.title} lead={head.lead} />
            </div>
            {children}
            {phone && (
              <Button className="h-11 w-full shrink-0" onClick={onHome}>
                {t('review.done')}
              </Button>
            )}
          </div>
        )}
      </div>
    </FullScreen>
  )
}
