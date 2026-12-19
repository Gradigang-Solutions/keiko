import { TextLink } from '@/shared/ui/buttons/TextLink'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useT } from '@/shared/hooks/i18n/useT'
import { useSignUps } from '@/features/account'

export function OfflineLink() {
  const t = useT()
  const device = useDevice()
  const signUps = useSignUps()
  if (!signUps.offline) return null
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
