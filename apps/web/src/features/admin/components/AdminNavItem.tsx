import { useLocation } from '@tanstack/react-router'
import { ShieldCheck } from 'lucide-react'
import { NavItem } from '@/shared/ui/nav/NavItem'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'
import { useIsAdmin } from '../hooks/useIsAdmin'

export function AdminNavItem({ rail }: { rail: boolean }) {
  const t = useT()
  const run = useRun()
  const { pathname } = useLocation()
  const { admin } = useIsAdmin()
  const quarter = Math.floor(useMinute() / 15)
  const { data: alerts } = useServiceQuery('admin.alerts.get', admin ? undefined : null, [quarter])
  if (!admin) return null
  return (
    <NavItem
      href="/admin"
      run={() => run('nav.admin.open')}
      active={pathname === '/admin' || pathname.startsWith('/admin/')}
      icon={<ShieldCheck />}
      rail={rail}
      label={t('screen.admin')}
      {...(alerts ? { count: String(alerts) } : {})}
    >
      {t('screen.admin')}
    </NavItem>
  )
}
