import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { Pending } from '@/shared/ui/panel/Pending'
import { useT } from '@/shared/hooks/i18n/useT'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'
import { AboutGroup } from './AboutGroup'
import { MaintenanceGroup } from './MaintenanceGroup'
import { NoticeGroup } from './NoticeGroup'

export function ServerTab() {
  const t = useT()
  const { data, failed, reload } = useServiceQuery('admin.server.get', undefined)
  if (failed) return <EmptyNote>{t('admin.unreachable')}</EmptyNote>
  if (!data) return <Pending height={320} />
  return (
    <>
      <NoticeGroup notice={data.notice} onChange={reload} />
      <MaintenanceGroup settings={data} onChange={reload} />
      <AboutGroup settings={data} />
    </>
  )
}
