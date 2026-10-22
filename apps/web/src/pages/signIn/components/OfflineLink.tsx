import { TextLink } from '@/shared/ui/buttons/TextLink'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { useT } from '@/shared/hooks/i18n/useT'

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
