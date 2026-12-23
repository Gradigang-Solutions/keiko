import { useEffect, useEffectEvent } from 'react'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { switchAccount } from '@/shared/lib/account/switchAccount'
import type { WebDevice } from '@/shared/lib/device'
import { shell } from '@/shared/lib/native/shell'

interface Address {
  show(library: string): void
  clear(): void
}

let tapped: ((library: string) => void) | null = null
let listening = false

function listen() {
  if (listening) return
  listening = true
  shell()?.addListener('reminder', ({ library }) => tapped?.(library))
}

export function useReminderTaps(device: WebDevice, address: Address) {
  const t = useT()
  const follow = useEffectEvent((library: string) => {
    if (library === device.library.id) return
    device.registry
      .get(library)
      .then((other) => (other ? switchAccount(device, other) : address.clear()))
      .catch((error: unknown) => reportFailure(t, error))
  })
  useEffect(() => {
    if (!shell()) return
    const library = new URLSearchParams(location.search).get('library')
    if (library) follow(library)
    tapped = (id) => {
      address.show(id)
      follow(id)
    }
    listen()
  }, [address])
}
