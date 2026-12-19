import { ShieldCheck } from 'lucide-react'
import { LinkRow } from '@/shared/ui/rows/LinkRow'
import { useT } from '@/shared/hooks/i18n/useT'
import { useIsAdmin } from '../hooks/useIsAdmin'

export function AdminNavRow() {
  const t = useT()
  const { admin } = useIsAdmin()
  if (!admin) return null
  return <LinkRow icon={<ShieldCheck />} label={t('screen.admin')} command={['nav.admin.open']} />
}
