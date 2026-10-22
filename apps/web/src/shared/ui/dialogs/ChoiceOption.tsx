import type { ReactNode } from 'react'

export function ChoiceOption({
  title,
  hint,
  onSelect,
  disabled = false,
  titleDir,
}: {
  title: ReactNode
  hint: ReactNode
  onSelect: () => void
  disabled?: boolean
  titleDir?: 'auto'
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onSelect}
      className="flex flex-col gap-1 rounded-md border border-line bg-surface p-4 text-start transition-colors hover:bg-pane"
    >
      <span dir={titleDir} className="text-body font-semibold">
        {title}
      </span>
      <span className="text-ui text-ink-3">{hint}</span>
    </button>
  )
}
