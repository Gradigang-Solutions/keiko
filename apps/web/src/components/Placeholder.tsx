import type { MessageKey } from '@keiko/i18n'
import { useT } from '@/lib/language'

export function Placeholder({ title, step }: { title: MessageKey; step?: string }) {
  const t = useT()
  return (
    <div className="mx-auto flex w-full max-w-content flex-col gap-1.5 px-7 pt-8 pb-7">
      <h1 className="font-serif text-page-title leading-[1.1] font-normal tracking-display">
        {t(title)}
      </h1>
      {step && <p className="text-lead text-ink-3">{t('screen.comingWith', { step })}</p>}
    </div>
  )
}
