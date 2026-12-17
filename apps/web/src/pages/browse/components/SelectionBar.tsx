import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { PhoneTextButton } from '@/shared/ui/buttons/PhoneTextButton'
import { useBrowse } from '../hooks/useBrowse'

export function SelectionBar() {
  const t = useT()
  const run = useRun()
  const { selected, selecting, selectAll } = useBrowse()
  if (!selecting && selected.size === 0) return <PhoneBar hidden />
  return (
    <PhoneBar
      fill={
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
