import { messageOf } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'

export function Failure({ error }: { error: unknown }) {
  const t = useT()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-paper">
      <p className="font-serif text-2xl">{t('startup.failed')}</p>
      <p className="text-ink-3">{messageOf(error)}</p>
    </div>
  )
}
