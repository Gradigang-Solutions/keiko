import { Button } from '@keiko/ui-web/components/button'
import { toast } from '@keiko/ui-web/components/sonner'
import { LayoutDashboard, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { useStatsEditor, type StatsLayout } from '../../hooks/useStatsEditor'

export function ResetActions() {
  const t = useT()
  const { bus } = useDevice()
  const run = useRun()
  const { custom, before } = useStatsEditor()
  const [asking, setAsking] = useState(false)
  const putBack = async (layout: StatsLayout) => {
    try {
      if (layout.custom) await bus.execute('stats.layout.set', { cards: [...layout.cards] })
      else await bus.execute('stats.layout.reset')
      toast(t('stats.pageReset'), {
        id: 'undo',
        action: { label: t('undo.undo'), onClick: () => run('app.undo') },
      })
    } catch (error) {
      reportFailure(t, error)
    }
  }
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={!before}
        onClick={() => before && void putBack(before)}
      >
        <RotateCcw />
        {t('stats.resetPage')}
      </Button>
      <Button size="sm" variant="outline" disabled={!custom} onClick={() => setAsking(true)}>
        <LayoutDashboard />
        {t('stats.defaultLayout')}
      </Button>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={t('stats.defaultConfirm')}
        body={t('stats.defaultConfirmBody')}
        action={t('stats.defaultLayout')}
        destructive
        onConfirm={() => run('stats.layout.reset')}
      />
    </>
  )
}
