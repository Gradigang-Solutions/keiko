import { useEffect, useRef } from 'react'

export function useLastAnswer<T>(value: T | undefined): T | undefined {
  const last = useRef(value)
  useEffect(() => {
    if (value !== undefined) last.current = value
  }, [value])
  return value === undefined ? last.current : value
}
