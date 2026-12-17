import { useT } from '@/shared/hooks/i18n/useT'

const version = import.meta.env.KEIKO_VERSION

export function VersionLink() {
  const t = useT()
  return (
    <a
      href={`https://github.com/Gradigang-Solutions/keiko/releases/tag/v${version}`}
      target="_blank"
      rel="noreferrer"
      aria-label={t('shell.releaseNotes', { version })}
      className="self-center font-mono text-meta text-ink-4 hover:text-ink-2"
    >
      Keiko {version}
    </a>
  )
}
