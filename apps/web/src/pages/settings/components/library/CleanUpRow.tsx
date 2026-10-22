import { Button } from '@keiko/ui-web/components/button'
import { Progress } from '@keiko/ui-web/components/progress'
import { toast } from '@keiko/ui-web/components/sonner'
import { useState } from 'react'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { SettingRow } from '@/shared/ui/SettingRow'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'

export function CleanUpRow() {
  const t = useT()
  const { bus } = useDevice()
  const format = useFormat()
  const [asking, setAsking] = useState(false)
  const [running, setRunning] = useState<{ share: number | null } | null>(null)
  const purge = async () => {
    setRunning({ share: null })
    try {
      const gone = await bus.execute('library.deleted.purge', undefined, {
        confirmed: true,
        onProgress: ({ done, total }) => setRunning({ share: total ? done / total : null }),
      })
      const nothing = Object.values(gone).every((count) => count === 0)
      toast.success(
        nothing
          ? t('settings.cleanUpNothing')
          : t('settings.cleanedUp', {
              cards: format.number(gone.cards),
              reviews: format.number(gone.reviews),
              media: format.number(gone.media),
            }),
      )
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setRunning(null)
      setAsking(false)
    }
  }
  return (
    <SettingRow label={t('settings.cleanUp')} description={t('settings.cleanUpBody')}>
      <Button variant="dangerOutline" size="sm" onClick={() => setAsking(true)}>
        {t('settings.cleanUpAction')}
      </Button>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={t('settings.cleanUpTitle')}
        body={t('settings.cleanUpConfirm')}
        action={t('settings.cleanUp')}
        destructive
        busy={running !== null}
        stay
        onConfirm={() => void purge()}
      >
        {running && <Progress value={running.share === null ? null : running.share * 100} />}
      </Confirm>
    </SettingRow>
  )
}
