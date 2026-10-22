import { Button } from '@keiko/ui-web/components/button'
import { Eye, PenLine } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { SheetBar } from '@/components/dialogs/modal/SheetBar'
import { HeaderBar } from '@/components/page/HeaderBar'

/** The sheet bar on phone; on wide, the header with `header`, the preview switch and `controls`. */
export function CardEditorHeader({
  header,
  controls,
  preview,
  onPreview,
  onCancel,
  onSave,
}: {
  header?: ReactNode
  controls?: ReactNode
  preview: boolean
  onPreview: () => void
  onCancel: () => void
  onSave: () => void
}) {
  const t = useT()
  const phone = usePhone()
  if (phone) {
    return (
      <SheetBar
        title={t('editor.editCard')}
        onCancel={onCancel}
        action={t('editor.save')}
        onAction={onSave}
      />
    )
  }
  return (
    <HeaderBar border>
      <span className="text-ui font-semibold">{t('editor.card')}</span>
      {header}
      <Button variant="ghost" size="sm" className="ms-auto h-7 gap-1.5 text-ui" onClick={onPreview}>
        {preview ? <PenLine className="size-3.5" /> : <Eye className="size-3.5" />}
        {preview ? t('editor.backToEdit') : t('editor.asInReview')}
      </Button>
      {controls}
    </HeaderBar>
  )
}
