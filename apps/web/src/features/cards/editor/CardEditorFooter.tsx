import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { CommandKeys } from '@/components/controls/CommandKeys'
import { HeaderBar } from '@/components/page/HeaderBar'

/** The unsaved hint, Discard and Save; the phone saves from its sheet bar instead. */
export function CardEditorFooter({
  dirty,
  onDiscard,
  onSave,
}: {
  dirty: boolean
  onDiscard: () => void
  onSave: () => void
}) {
  const t = useT()
  const phone = usePhone()
  return (
    <HeaderBar edge="bottom" border className={cn(phone && 'hidden')}>
      {dirty && <span className="text-ui text-amber">{t('editor.unsaved')}</span>}
      <span className="text-meta text-ink-4">{!dirty && t('editor.formats')}</span>
      <Button variant="ghost" className="ms-auto" disabled={!dirty} onClick={onDiscard}>
        {t('editor.discard')}
      </Button>
      <Button disabled={!dirty} onClick={onSave}>
        {t('editor.save')}
        <CommandKeys id="card.update" className="border-on-brand/30 bg-on-brand/15 text-on-brand" />
      </Button>
    </HeaderBar>
  )
}
