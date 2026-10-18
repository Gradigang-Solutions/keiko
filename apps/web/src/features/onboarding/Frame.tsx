import { cn } from 'cn'
import type { ReactNode } from 'react'
import { useT } from '@/lib/language'

/**
 * An onboarding step's screen (13 §1): the logo and the step's pills, then its column, max 620
 * px, on paper with a soft accent glow at the top.
 */
export function Frame({
  step,
  steps,
  children,
}: {
  step: number
  steps: number
  children: ReactNode
}) {
  const t = useT()
  return (
    <div className="flex min-h-dvh flex-col bg-paper bg-[radial-gradient(ellipse_at_top,var(--accent-soft),transparent_60%)] px-4 pt-[max(env(safe-area-inset-top),1.25rem)] pb-8 sm:px-8">
      <header className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex size-8 items-center justify-center rounded-[8px] bg-brand font-logo text-lg leading-none font-semibold text-[#FAFAF8]"
        >
          稽
        </span>
        <span className="font-serif text-[20px]">Keiko</span>
        <span className="ms-auto flex items-center gap-2 text-[12.5px] text-ink-4">
          {Array.from({ length: steps }, (_, i) => (
            <span
              key={i}
              className={cn(
                'rounded-full bg-brand',
                i + 1 === step ? 'h-1.5 w-5' : 'size-1.5',
                i + 1 > step && 'bg-line',
              )}
            />
          ))}
          {t('onboarding.step', { step, steps })}
        </span>
      </header>
      <main className="mx-auto flex w-full max-w-[620px] flex-1 flex-col gap-7 pt-12 sm:pt-16">
        {children}
      </main>
    </div>
  )
}
