import type { EditorMode } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/lib/i18n/useT'

/** Write, split or preview, beside the field's label. */
export function ModeSwitch({
  label,
  modes,
  mode,
  onChange,
}: {
  label: string
  modes: readonly EditorMode[]
  mode: EditorMode
  onChange: (mode: EditorMode) => void
}) {
  const t = useT()
  return (
    <div role="radiogroup" aria-label={label} className="ms-auto flex gap-0.5">
      {modes.map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => onChange(m)}
          className={cn(
            'rounded-md px-2 py-0.5 text-caption',
            mode === m ? 'bg-pane font-medium text-ink-1' : 'text-ink-4 hover:text-ink-2',
          )}
        >
          {t(`editor.${m}`)}
        </button>
      ))}
    </div>
  )
}
