import { useEffect } from 'react'

// Best effort: Chrome and Safari decide on their own, Firefox asks the user once; without it Safari
// clears storage after 7 days without a visit.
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
