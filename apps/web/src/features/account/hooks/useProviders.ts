import { useEffect, useState } from 'react'
import { providers as loadProviders, type Provider } from '@/shared/lib/account/auth/authClient'

/** The providers this server signs in with. */
export function useProviders() {
  const [available, setAvailable] = useState<Provider[]>([])
  useEffect(() => {
    loadProviders()
      .then(setAvailable)
      .catch(() => {})
  }, [])
  return available
}
