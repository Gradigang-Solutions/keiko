import { Button } from '@keiko/ui-web/components/button'
import { toast } from '@keiko/ui-web/components/sonner'
import { useState } from 'react'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { SettingRow } from '@/shared/ui/SettingRow'
import { useBusy } from '@/shared/hooks/device/useRun'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useT } from '@/shared/hooks/i18n/useT'

export function CompactRow({ onDone }: { onDone: () => void }) {
  const t = useT()
  const { bus } = useDevice()
  const [asking, setAsking] = useState(false)
  const [busy, during] = useBusy()
  const compact = () =>
    during(async () => {
      const { proposals } = await bus.execute('library.compact', undefined, { confirmed: true })
      setAsking(false)
      await bus.execute('sync.run')
      onDone()
      toast(proposals > 0 ? t('settings.compacted') : t('settings.compactNothing'))
    })
  return (
    <SettingRow label={t('settings.compact')} description={t('settings.compactInfo')}>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => setAsking(true)}>
        {t('settings.compactButton')}
      </Button>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={t('settings.compactConfirm')}
        body={t('settings.compactConfirmBody')}
        action={t('settings.compactButton')}
        busy={busy}
        onConfirm={() => void compact()}
      />
    </SettingRow>
  )
}
