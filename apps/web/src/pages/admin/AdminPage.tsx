import { useParams } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import type { AdminTab } from '@keiko/commands'
import { MenuFrame } from '@/shared/ui/page/MenuFrame'
import { NotFound } from '@/shared/ui/page/NotFound'
import { Page } from '@/shared/ui/page/Page'
import { usePhone } from '@/shared/hooks/usePhone'
import { useIsAdmin } from '@/features/admin'
import { AccountView } from './components/account/AccountView'
import { AccountsTab } from './components/accounts/AccountsTab'
import { AdminIndex } from './components/frame/AdminIndex'
import { AdminMenu } from './components/frame/AdminMenu'
import { PhoneAdminSection } from './components/frame/PhoneAdminSection'
import { Overview } from './components/overview/Overview'
import { SignUpTab } from './components/registration/SignUpTab'
import { adminSection } from './lib/sections'

const bodies: Record<AdminTab, () => ReactNode> = {
  overview: () => <Overview />,
  accounts: () => <AccountsTab />,
  registration: () => <SignUpTab />,
}

export function AdminPage() {
  const phone = usePhone()
  const { tab, userId } = useParams({ strict: false }) as { tab?: string; userId?: string }
  const { admin, known } = useIsAdmin()
  if (!known) return null
  if (!admin) return <NotFound title="screen.notFound" />
  const current = userId ? 'accounts' : adminSection(tab)
  const body = userId ? (
    <AccountView key={userId} userId={userId} />
  ) : (
    bodies[current ?? 'overview']()
  )
  if (phone) {
    if (userId)
      return (
        <Page layout="phone" gap="tight" top="bar">
          {body}
        </Page>
      )
    if (!current) return <AdminIndex />
    return <PhoneAdminSection tab={current}>{body}</PhoneAdminSection>
  }
  return (
    <MenuFrame menu={<AdminMenu current={current ?? 'overview'} />} body="wide">
      {body}
    </MenuFrame>
  )
}
