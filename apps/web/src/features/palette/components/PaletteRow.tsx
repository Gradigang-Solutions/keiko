import type { ReactNode } from 'react'
import { LauncherOption } from '@/shared/ui/launcher/LauncherOption'

export function PaletteRow({
  id,
  active,
  onHover,
  onClick,
  icon,
  title,
  detail,
  end,
}: {
  id: string
  active: boolean
  onHover: () => void
  onClick: () => void
  icon?: ReactNode
  title: ReactNode
  detail?: ReactNode
  end?: ReactNode
}) {
  return (
    <LauncherOption id={id} active={active} onHover={onHover} onClick={onClick}>
      {icon}
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="truncate text-body text-ink-1">{title}</span>
        {detail && <span className="truncate text-ui text-ink-4">{detail}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2.5">{end}</span>
    </LauncherOption>
  )
}
