import type { SyncProgress } from '@keiko/data'
import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Progress } from '@keiko/ui-web/components/progress'
import { cn } from '@keiko/ui-web/lib/utils'
import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IconTile } from '@/shared/ui/controls/IconTile'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { progressLine, stepShare } from '@/shared/lib/sync/status'

/** A quick sync doesn't flash Y1. */
const OVERLAY_DELAY = 300
/** A library coming down, not a few changes. */
const OVERLAY_ROWS = 1000

export function SyncingDialog({
  progress,
  watching,
  reviewing,
  onHide,
}: {
  progress: SyncProgress | null
  watching: boolean
  reviewing: boolean
  onHide: () => void
}) {
  const t = useT()
  const format = useFormat()
  const big =
    (progress?.step === 'download' && (progress.total ?? 0) >= OVERLAY_ROWS) ||
    progress?.step === 'prepare'
  const wanted = watching || (big && !reviewing)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!wanted) {
      setShown(false)
      return
    }
    const timer = setTimeout(() => setShown(true), OVERLAY_DELAY)
    return () => clearTimeout(timer)
  }, [wanted])
  const line = progress ? progressLine(progress, t, format.number) : t('syncing.starting')
  const keep = (event: Event) => {
    if (!watching) event.preventDefault()
  }
  return (
    <Dialog open={wanted && shown} onOpenChange={(open) => !open && watching && onHide()}>
      <DialogContent
        data-holds="nothing"
        showCloseButton={false}
        onEscapeKeyDown={keep}
        onPointerDownOutside={keep}
        aria-describedby={undefined}
      >
        <DialogHeader>
          <div className="flex items-center gap-3">
            <IconTile icon={<RefreshCw className="motion-safe:animate-spin" />} tone="brand" />
            <DialogTitle>{t('syncing.title')}</DialogTitle>
          </div>
        </DialogHeader>
        <p role="status" className="text-ui text-ink-3">
          {line}
        </p>
        <Progress
          value={progress?.total ? stepShare(progress) * 100 : 0}
          className={cn(!progress?.total && 'motion-safe:animate-pulse')}
        />
        {watching && (
          <>
            <p className="text-ui text-ink-4">{t('syncing.keepUsing')}</p>
            <DialogFooter>
              <Button variant="outline" onClick={onHide}>
                {t('syncing.hide')}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
