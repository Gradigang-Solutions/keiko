import { BackLink } from '@/shared/ui/page/BackLink'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { Pill } from '@/shared/ui/controls/Pill'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { Pending } from '@/shared/ui/panel/Pending'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'
import { Avatar } from '@/features/account'
import { AccountActions } from './AccountActions'
import { AccountDevices } from './AccountDevices'
import { AccountFigures } from './AccountFigures'
import { AccountQuota } from './AccountQuota'

export function AccountView({ userId }: { userId: string }) {
  const t = useT()
  const run = useRun()
  const { data: account, failed, reload } = useServiceQuery('admin.account.get', { userId })
  const back = (
    <BackLink
      label={t('admin.tab.accounts')}
      onBack={() => run('nav.admin.open', { tab: 'accounts' })}
    />
  )
  if (failed) {
    return (
      <>
        {back}
        <EmptyNote>{t('admin.accountGone')}</EmptyNote>
      </>
    )
  }
  if (!account) return <Pending height={320} />
  return (
    <>
      {back}
      <div className="flex items-center gap-4">
        <Avatar name={account.name} image={account.image} size="bar" />
        <PageHeader
          title={account.name}
          titleDir="auto"
          size="compact"
          lead={account.email ?? undefined}
          aside={account.admin && <Pill tone="brand">{t('admin.adminRole')}</Pill>}
        />
      </div>
      <AccountFigures account={account} />
      <AccountQuota account={account} onChange={reload} />
      <AccountDevices devices={account.devices} />
      <AccountActions account={account} onChange={reload} />
    </>
  )
}
