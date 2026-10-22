import { cn } from '@keiko/ui-web/lib/utils'
import { ArrowUp, Square } from 'lucide-react'
import { useT } from '@/lib/i18n/useT'

/** Send, or stop while the answer runs. `tips` adds the hover titles. */
export function SendButton({
  running,
  disabled,
  tips = false,
  className,
  onSend,
  onStop,
}: {
  running: boolean
  disabled: boolean
  tips?: boolean
  className?: string
  onSend: () => void
  onStop: () => void
}) {
  const t = useT()
  const label = t(running ? 'ask.stop' : 'ask.send')
  return (
    <button
      type="button"
      aria-label={label}
      title={tips ? label : undefined}
      disabled={!running && disabled}
      className={cn(
        'flex size-7 items-center justify-center rounded-md bg-ink-1 text-paper disabled:opacity-30',
        className,
      )}
      onClick={running ? onStop : onSend}
    >
      {running ? <Square className="size-3 fill-current" /> : <ArrowUp className="size-4" />}
    </button>
  )
}
