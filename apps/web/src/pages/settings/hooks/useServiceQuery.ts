import type { QueryId, QueryMap } from '@keiko/commands'
import { useCallback, useEffect, useState } from 'react'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import type { WholeParams } from '@/shared/hooks/read/useQuery'

type AnyQuery = (id: string, params?: unknown) => Promise<unknown>

/**
 * A read from the server or the AI service, which aren't in the store: no change there reads
 * again, `reload` does. The last answer stays while it reads; null params ask nothing.
 */
export function useServiceQuery<K extends QueryId>(
  id: K,
  params: WholeParams<K> | null,
  refresh: readonly unknown[] = [],
) {
  const { bus } = useDevice()
  const [data, setData] = useState<QueryMap[K]['result']>()
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const key = JSON.stringify(params)
  useEffect(() => {
    if (params === null) return
    let live = true
    ;(bus.query as AnyQuery)(id, params)
      .then((value) => {
        if (!live) return
        setData(value as QueryMap[K]['result'])
        setFailed(false)
      })
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the params
  }, [bus, id, key, version, ...refresh])
  return { data, failed, reload }
}
