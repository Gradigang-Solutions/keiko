import { TextLink } from '@/components/buttons/TextLink'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'

export function OfflineLink() {
  const t = useT()
  const device = useDevice()
  return (
    <TextLink
      tone="muted"
      className="self-center"
      onClick={() => void device.bus.execute('account.useOffline')}
    >
      {t('signIn.offline')}
    </TextLink>
  )
}
