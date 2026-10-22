import { useRun } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { PhoneTextButton } from '@/shared/ui/buttons/PhoneTextButton'
import { useBrowse } from '../hooks/state/useBrowse'

export function SelectionBar() {
  const t = useT()
  const run = useRun()
  const { selected, selecting, selectAll } = useBrowse()
  if (!selecting && selected.size === 0) return null
  return (
    <PhoneBar
      actions={
        <div className="flex flex-1 items-center justify-between text-lead">
          <PhoneTextButton onClick={() => void selectAll()}>
            {t('browse.selectAll')}
          </PhoneTextButton>
          <span className="font-semibold">{t('browse.selected', { count: selected.size })}</span>
          <PhoneTextButton strong onClick={() => run('ui.browse.selection.clear')}>
            {t('browse.done')}
          </PhoneTextButton>
        </div>
      }
    />
  )
}
