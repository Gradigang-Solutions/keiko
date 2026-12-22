import { useDirection } from '@keiko/ui-web/components/direction'
import { Tooltip, TooltipContent, TooltipTrigger } from '@keiko/ui-web/components/tooltip'
import type { ReactElement } from 'react'

export function RailTip({
  rail,
  label,
  children,
}: {
  rail: boolean
  label: string
  children: ReactElement
}) {
  // direction-ok: Radix's sides are physical; this one faces the content in either direction.
  const side = useDirection() === 'rtl' ? 'left' : 'right'
  if (!rail) return children
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  )
}
