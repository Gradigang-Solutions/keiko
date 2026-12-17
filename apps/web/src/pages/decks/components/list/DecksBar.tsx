import { AddButton } from '@/shared/ui/buttons/AddButton'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

export function DecksBar() {
  const t = useT()
  const run = useRun()
  return (
    <PhoneBar
      title={t('screen.decks')}
      actions={<AddButton label={t('shell.newCard')} onClick={() => run('ui.newCard.open')} />}
    />
  )
}
