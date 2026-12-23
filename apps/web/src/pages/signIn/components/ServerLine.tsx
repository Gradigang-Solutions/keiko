import { useState } from 'react'
import { ServerDialog } from '@/features/account'
import { useShellInfo } from '@/shared/hooks/device/useShellInfo'
import { useT } from '@/shared/hooks/i18n/useT'
import { TextLink } from '@/shared/ui/buttons/TextLink'

export function ServerLine() {
  const t = useT()
  const info = useShellInfo()
  const [changing, setChanging] = useState(false)
  if (!info?.server) return null
  return (
    <p className="flex flex-wrap justify-center gap-x-2 text-ui text-ink-3">
      <span>{t('server.current', { host: new URL(info.server).host })}</span>
      <TextLink onClick={() => setChanging(true)}>{t('server.change')}</TextLink>
      <ServerDialog open={changing} onClose={() => setChanging(false)} />
    </p>
  )
}
