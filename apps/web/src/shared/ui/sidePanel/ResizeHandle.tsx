import { cn } from '@keiko/ui-web/lib/utils'
import type { useResize } from '@/shared/hooks/useResize'

export function ResizeHandle({
  resize,
  edge,
}: {
  resize: Pick<ReturnType<typeof useResize>, 'separator' | 'dragging'>
  edge: 'start' | 'end'
}) {
  return (
    <div
      {...resize.separator}
      className={cn(
        'absolute inset-y-0 z-10 w-2 cursor-col-resize outline-none hover:bg-brand/20 focus-visible:bg-brand/20',
        edge === 'start' ? '-start-1' : '-end-1',
        resize.dragging && 'bg-brand/20',
      )}
    />
  )
}
