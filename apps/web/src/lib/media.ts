import { useEffect, useState } from 'react'
import { useDevice } from './deviceContext'
import { typedBlob } from './files'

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

export function useFileUrl(hash: string | null): string | null | undefined {
  const { files } = useDevice()
  const [url, setUrl] = useState<{ hash: string; url: string | null }>()
  useEffect(() => {
    if (!hash) return
    let live = true
    let made: string | null = null
    files
      .get(hash)
      .then(async (blob) => {
        const typed = blob && (await typedBlob(blob))
        if (!live) return
        made = typed ? URL.createObjectURL(typed) : null
        setUrl({ hash, url: made })
      })
      .catch(() => live && setUrl({ hash, url: null }))
    return () => {
      live = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [files, hash])
  return hash && url?.hash === hash ? url.url : hash ? undefined : null
}
