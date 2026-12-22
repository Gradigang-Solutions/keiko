import { ChartContainer } from '@keiko/ui-web/components/chart'
import { cn } from '@keiko/ui-web/lib/utils'
import type { ComponentProps } from 'react'

export const axisTick = { fontSize: 11, fill: 'var(--color-ink-4)' }

/** Charts read left to right in every language. Without a width the chart fills its row. */
export function ChartFrame({
  color = 'var(--color-green)',
  height,
  width,
  className,
  children,
}: {
  color?: string
  height: number | 'fill'
  width?: number
  className?: string
  children: ComponentProps<typeof ChartContainer>['children']
}) {
  return (
    <ChartContainer
      config={{ value: { label: '', color } }}
      className={cn(
        'aspect-auto',
        width === undefined ? 'w-full' : 'shrink-0',
        height === 'fill' && 'min-h-0 flex-1',
        className,
      )}
      style={{ ...(height === 'fill' ? {} : { height }), width }}
      dir="ltr"
    >
      {children}
    </ChartContainer>
  )
}
