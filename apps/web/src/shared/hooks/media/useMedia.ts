import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useDevice } from '../device/useDevice'
import { typedBlob } from '@/shared/lib/typedBlob'

let urls: ReadonlyMap<string, string> = new Map()
const pending = new Set<string>()
const listeners = new Set<() => void>()

const loadedUrls = () => urls

function onLoaded(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export interface Media {
  resolve: (name: string) => string | null
}

// Unknown names are looked up after the render, and the faces render again once they're known; a
// missing one stays a placeholder.
const NONE = {}

export function useMedia(own: Readonly<Record<string, string>> = NONE): Media {
  const { files } = useDevice()
  const loaded = useSyncExternalStore(onLoaded, loadedUrls)
  const [asked] = useState(() => new Map<string, string | null>())
  useEffect(() => {
    const wanted = [...asked].filter(([key]) => !urls.has(key) && !pending.has(key))
    if (wanted.length === 0) return
    for (const [key] of wanted) pending.add(key)
    const load = async (key: string, hash: string | null): Promise<[string, string][]> => {
      try {
        const name = key.slice(key.indexOf('/') + 1)
        const blob = await (hash ? files.get(hash) : files.byName(name))
        // react-doctor-disable-next-line react-doctor/no-create-object-url-without-revoke -- every card shares them until the app closes
        return blob ? [[key, URL.createObjectURL(await typedBlob(blob, name))]] : []
      } catch (error) {
        console.error(error)
        return []
      }
    }
    void Promise.all(wanted.map(([key, hash]) => load(key, hash))).then((found) => {
      // One not here yet (a download under way) is looked up again at a later render.
      for (const [key] of wanted) pending.delete(key)
      const added = found.flat()
      if (added.length === 0) return
      urls = new Map([...urls, ...added])
      for (const listener of listeners) listener()
    })
  })
  return useMemo(
    () => ({
      resolve: (name) => {
        const hash = Object.hasOwn(own, name) ? own[name]! : null
        const key = `${hash ?? ''}/${name}`
        const url = loaded.get(key)
        if (!url) asked.set(key, hash)
        return url ?? null
      },
    }),
    [own, asked, loaded],
  )
}
