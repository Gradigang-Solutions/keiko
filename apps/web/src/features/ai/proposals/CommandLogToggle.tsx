import { cn } from '@keiko/ui-web/lib/utils'
import { Terminal } from 'lucide-react'
import { useT } from '@/lib/i18n/useT'

/** Shows the commands in place of the changes. */
export function CommandLogToggle({
  on,
  onChange,
}: {
  on: boolean
  onChange: (on: boolean) => void
}) {
  const t = useT()
  return (
    <button
      type="button"
      aria-pressed={on}
      title={t('ask.commandLogHint')}
      className={cn(
        'flex items-center gap-1.5 rounded-md px-2 py-1 text-ui',
        on ? 'bg-ink-1 text-surface' : 'text-ink-3 hover:bg-pane hover:text-ink-1',
      )}
      onClick={() => onChange(!on)}
    >
      <Terminal className="size-3.5" />
      {t('ask.commandLog')}
    </button>
  )
}
