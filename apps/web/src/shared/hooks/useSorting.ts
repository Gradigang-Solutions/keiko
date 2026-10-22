import { useState } from 'react'

export interface Sorting<Key extends string> {
  by: Key
  descending: boolean
}

export function useSorting<Key extends string>(
  descending: Record<Key, boolean>,
  initial: Sorting<NoInfer<Key>>,
) {
  const [sort, setSort] = useState(initial)
  const toggle = (by: Key) =>
    setSort((current) =>
      current.by === by
        ? { by, descending: !current.descending }
        : { by, descending: descending[by] },
    )
  return { sort, toggle }
}
