import { useLocation } from '@tanstack/react-router'
import { ShieldCheck } from 'lucide-react'
import { NavItem } from '@/shared/ui/nav/NavItem'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useIsAdmin } from '../hooks/useIsAdmin'

export function AdminNavItem({ rail }: { rail: boolean }) {
  const t = useT()
  const run = useRun()
  const { pathname } = useLocation()
  const { admin } = useIsAdmin()
  if (!admin) return null
  return (
    <NavItem
      href="/admin"
      run={() => run('nav.admin.open')}
      active={pathname === '/admin' || pathname.startsWith('/admin/')}
      icon={<ShieldCheck />}
      rail={rail}
      label={t('screen.admin')}
    >
      {t('screen.admin')}
    </NavItem>
  )
}
