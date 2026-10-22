import { useLocation } from '@tanstack/react-router'
import { NavItem } from '@/shared/ui/nav/NavItem'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { isWithin, type Screen } from '../screens'

export function ScreenLink({ screen, rail }: { screen: Screen; rail: boolean }) {
  const t = useT()
  const run = useRun()
  const { pathname } = useLocation()
  const { command, label, icon: Icon, path } = screen
  return (
    <NavItem
      href={path}
      run={() => run(command)}
      active={isWithin(pathname, path)}
      icon={<Icon />}
      rail={rail}
      label={t(label)}
    >
      {t(label)}
    </NavItem>
  )
}
