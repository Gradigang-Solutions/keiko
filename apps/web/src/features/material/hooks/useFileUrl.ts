import { useEffect, useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { typedBlob } from '@/shared/lib/typedBlob'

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
        // react-doctor-disable-next-line react-doctor/no-create-object-url-without-revoke -- the effect's cleanup revokes it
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
