import { useParams } from '@tanstack/react-router'
import { Page } from '@/shared/ui/page/Page'
import { NotFound } from '@/shared/ui/page/NotFound'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { usePhone } from '@/shared/hooks/usePhone'
import { useT } from '@/shared/hooks/i18n/useT'
import { useIsAdmin } from '@/features/admin'
import { AccountView } from './components/account/AccountView'
import { AccountsTable } from './components/accounts/AccountsTable'
import { AdminTabs } from './components/AdminTabs'
import { Overview } from './components/overview/Overview'
import { InvitesGroup } from './components/registration/InvitesGroup'
import { RegistrationGroup } from './components/registration/RegistrationGroup'

export function AdminPage() {
  const t = useT()
  const phone = usePhone()
  const { tab, userId } = useParams({ strict: false }) as { tab?: string; userId?: string }
  const { admin, known } = useIsAdmin()
  if (!known) return null
  if (!admin) return <NotFound title="screen.notFound" />
  return (
    <Page layout={phone ? 'phone' : 'wide'} gap="tight" top="bar">
      {userId ? (
        <AccountView key={userId} userId={userId} />
      ) : (
        <>
          <PageHeader title={t('screen.admin')} size="compact" actions={<AdminTabs tab={tab} />} />
          {tab === 'accounts' ? (
            <AccountsTable />
          ) : tab === 'registration' ? (
            <>
              <RegistrationGroup />
              <InvitesGroup />
            </>
          ) : (
            <Overview />
          )}
        </>
      )}
    </Page>
  )
}
