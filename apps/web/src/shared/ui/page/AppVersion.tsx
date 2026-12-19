import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/shared/hooks/i18n/useT'

const version = import.meta.env.KEIKO_VERSION

export function AppVersion({ named = false, className }: { named?: boolean; className?: string }) {
  const t = useT()
  return (
    <a
      href={`https://github.com/Gradigang-Solutions/keiko/releases/tag/v${version}`}
      target="_blank"
      rel="noreferrer"
      aria-label={t('shell.releaseNotes', { version })}
      title={t('shell.releaseNotes', { version })}
      className={cn('font-mono text-meta text-ink-4 hover:text-ink-2', className)}
    >
      {named ? `Keiko ${version}` : version}
    </a>
  )
}
