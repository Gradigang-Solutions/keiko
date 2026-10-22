import { useEffect, useState } from 'react'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { typedBlob } from '@/shared/lib/typedBlob'

const urls = new Map<string, string>()
const pending = new Set<string>()
const listeners = new Set<() => void>()

// Unknown names are looked up after the render, and the faces render again once they're known; a
// missing one stays a placeholder.
export function useMedia(): { resolve: (name: string) => string | null; version: number } {
  const { files } = useDevice()
  const [version, setVersion] = useState(0)
  const [asked] = useState(() => new Set<string>())
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1)
    listeners.add(bump)
    return () => void listeners.delete(bump)
  }, [])
  useEffect(() => {
    const names = [...asked].filter((name) => !urls.has(name) && !pending.has(name))
    if (names.length === 0) return
    for (const name of names) pending.add(name)
    void (async () => {
      let found = false
      for (const name of names) {
        const blob = await files.byName(name)
        if (blob) {
          urls.set(name, URL.createObjectURL(await typedBlob(blob, name)))
          found = true
        }
        // Not here yet (a download under way): a later render looks again.
        pending.delete(name)
      }
      if (found) for (const listener of listeners) listener()
    })().catch((error: unknown) => console.error(error))
  })
  return {
    resolve: (name) => {
      const url = urls.get(name)
      if (!url) asked.add(name)
      return url ?? null
    },
    version,
  }
}
