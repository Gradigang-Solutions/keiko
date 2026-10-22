import { useEffect, useState } from 'react'

export function useSettled<T>(value: T, ms = 150): [settled: T, settle: (now?: T) => void] {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return [settled, (now = value) => setSettled(now)]
}
