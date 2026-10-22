import type { ElementType, ReactNode } from 'react'
import { useT } from '@/lib/i18n/useT'

/** The phone sheet's top bar. The action submits `form` when given, else calls `onAction`. */
export function SheetBar({
  title,
  titleAs: Title = 'span',
  onCancel,
  cancel,
  action,
  onAction,
  form,
  canSubmit = true,
}: {
  title: ReactNode
  titleAs?: ElementType<{ className?: string; children?: ReactNode }>
  onCancel: () => void
  cancel?: string
  action: string
  onAction?: () => void
  form?: string
  canSubmit?: boolean
}) {
  const t = useT()
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line-soft px-4">
      <button type="button" className="text-lead text-brand-text" onClick={onCancel}>
        {cancel ?? t('dialog.cancel')}
      </button>
      <Title className="flex-1 text-center text-lead font-semibold">{title}</Title>
      <button
        type={form ? 'submit' : 'button'}
        form={form}
        disabled={!canSubmit}
        className="text-lead font-semibold text-brand-text disabled:text-ink-4"
        onClick={onAction}
      >
        {action}
      </button>
    </div>
  )
}
