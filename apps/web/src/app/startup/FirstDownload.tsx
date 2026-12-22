import { useT } from '@/shared/hooks/i18n/useT'
import { useSyncView } from '@/shared/hooks/sync/useSyncView'
import type { SyncController } from '@/shared/lib/sync/controller'
import { Rebuilding } from './Rebuilding'
import { Splash } from './Splash'

export function FirstDownload({ sync }: { sync: SyncController }) {
  const t = useT()
  const { state, progress } = useSyncView(sync)
  if (state !== 'syncing') return <Rebuilding progress={null} />
  return (
    <Splash
      line={t(progress?.step === 'prepare' ? 'syncing.prepare' : 'startup.downloading')}
      progress={progress ?? { done: 0, total: null }}
      note={t('startup.firstTime')}
    />
  )
}
