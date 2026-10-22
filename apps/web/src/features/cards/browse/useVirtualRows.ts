import { useVirtualizer } from '@tanstack/react-virtual'
import { useEffect, useRef } from 'react'

/** Rows drawn only near the view; `onEnd` asks for more once the last `ahead` rows show. */
export function useVirtualRows({
  count,
  height,
  overscan,
  ahead,
  onEnd,
}: {
  count: number
  height: number
  overscan: number
  ahead: number
  onEnd: () => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const rows = useVirtualizer({
    count,
    getScrollElement: () => scroller.current,
    estimateSize: () => height,
    overscan,
  })
  const items = rows.getVirtualItems()
  useEffect(() => {
    if ((items.at(-1)?.index ?? 0) >= count - ahead) onEnd()
  }, [items, count, ahead, onEnd])
  return { scroller, rows, items }
}
