import { Button } from '@keiko/ui-web/components/button'
import { Eye, PenLine } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { SheetBar } from '@/shared/ui/dialogs/modal/SheetBar'
import { HeaderBar } from '@/shared/ui/page/HeaderBar'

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
