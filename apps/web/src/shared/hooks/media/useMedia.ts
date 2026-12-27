import { useEffect, useMemo, useState } from 'react'
import { useDevice } from '../device/useDevice'
import { typedBlob } from '@/shared/lib/typedBlob'

const urls = new Map<string, string>()
const pending = new Set<string>()
const listeners = new Set<() => void>()

export interface Media {
  resolve: (name: string) => string | null
  version: number
}

// Unknown names are looked up after the render, and the faces render again once they're known; a
// missing one stays a placeholder.
const NONE = {}

export function useMedia(own: Readonly<Record<string, string>> = NONE): Media {
  const { files } = useDevice()
  const [version, setVersion] = useState(0)
  const [asked] = useState(() => new Map<string, string | null>())
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1)
    listeners.add(bump)
    return () => void listeners.delete(bump)
  }, [])
  useEffect(() => {
    const wanted = [...asked].filter(([key]) => !urls.has(key) && !pending.has(key))
    if (wanted.length === 0) return
    for (const [key] of wanted) pending.add(key)
    const load = async (key: string, hash: string | null) => {
      try {
        const name = key.slice(key.indexOf('/') + 1)
        const blob = await (hash ? files.get(hash) : files.byName(name))
        if (blob) urls.set(key, URL.createObjectURL(await typedBlob(blob, name)))
        return blob !== null
      } catch (error) {
        console.error(error)
        return false
      } finally {
        // Not here yet (a download under way): a later render looks again.
        pending.delete(key)
      }
    }
    void Promise.all(wanted.map(([key, hash]) => load(key, hash))).then((found) => {
      if (found.includes(true)) for (const listener of listeners) listener()
    })
  })
  return useMemo(
    () => ({
      resolve: (name) => {
        const hash = Object.hasOwn(own, name) ? own[name]! : null
        const key = `${hash ?? ''}/${name}`
        const url = urls.get(key)
        if (!url) asked.set(key, hash)
        return url ?? null
      },
      version,
    }),
    [own, asked, version],
  )
}
