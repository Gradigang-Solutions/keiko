import { Button } from '@keiko/ui-web/components/button'
import { useT } from '@/shared/hooks/i18n/useT'
import { takeOver } from './tabLock'

export function Elsewhere() {
  const t = useT()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-paper px-4 text-center">
      <p className="font-serif text-2xl">{t('startup.elsewhere')}</p>
      <p className="max-w-md text-ink-3">{t('startup.elsewhereBody')}</p>
      <Button onClick={takeOver}>{t('startup.useHere')}</Button>
    </div>
  )
}
