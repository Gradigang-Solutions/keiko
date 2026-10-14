import { useEffect } from 'react'

/**
 * Asks the browser to keep this site's storage (the library, its media) under storage pressure,
 * and in Safari past 7 days without a visit. Chrome and Safari decide on their own; Firefox asks
 * the user, once. Refused or unsupported, the library is kept as before: best effort.
 */
export function usePersistentStorage() {
  useEffect(() => {
    const storage = navigator.storage as StorageManager | undefined
    if (!storage?.persist) return
    storage
      .persisted()
      .then((persisted) => persisted || storage.persist())
      .catch(() => {})
  }, [])
}
