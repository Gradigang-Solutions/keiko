import { AddButton } from '@/shared/ui/buttons/AddButton'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

export function ChatsHeader() {
  const t = useT()
  const run = useRun()
  return (
    <PhoneBar
      title={t('screen.ai')}
      actions={
        <AddButton
          label={t('ask.newChat')}
          onClick={() => run('nav.ai.open', { chatId: crypto.randomUUID() })}
        />
      }
    />
  )
}
