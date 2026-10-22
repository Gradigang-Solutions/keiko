import { useEffect, useState } from 'react'

/** `value` once it has held for `ms`, so typing doesn't read on each key; `settle` skips the wait. */
export function useSettled<T>(value: T, ms = 150): [settled: T, settle: (now?: T) => void] {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return [settled, (now = value) => setSettled(now)]
}
