import { AddButton } from '@/shared/ui/buttons/AddButton'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

export function PhoneTopicsHeader() {
  const t = useT()
  const run = useRun()
  return (
    <PhoneBar
      title={t('screen.topics')}
      actions={<AddButton label={t('newTopic.title')} onClick={() => run('ui.newTopic.open')} />}
    />
  )
}
