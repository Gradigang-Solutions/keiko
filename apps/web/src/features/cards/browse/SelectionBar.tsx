import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { PhoneBar } from '@/components/phoneBar/PhoneBar'
import { PhoneTextButton } from '@/components/buttons/PhoneTextButton'
import { useBrowse } from './state/useBrowse'

/** The phone's bar while selecting: Select all, the count, Done. */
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
