import { useT } from '@/shared/hooks/i18n/useT'
import { ShownCards } from './components/ShownCards'

export function PreviewPage() {
  const t = useT()
  return (
    <main className="flex min-h-dvh flex-col gap-6 bg-paper p-6">
      <h1 className="text-lead text-ink-1">{t('preview.title')}</h1>
      <ShownCards />
    </main>
  )
}
