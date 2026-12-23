import { commands } from '@keiko/commands'
import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect, useEffectEvent } from 'react'
import { reviewUnderway } from '@/features/review'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { switchAccount } from '@/shared/lib/account/switchAccount'
import type { WebDevice } from '@/shared/lib/device'
import { shell } from '@/shared/lib/native/shell'
import type { SyncController } from '@/shared/lib/sync/controller'
import { OPEN_WINDOW, runsByItself, workIsOpen } from '@/shared/lib/screen/openWork'

const TOAST = 'reminderTapped'

interface Address {
  review(): string | null
  show(library: string): void
  renew(): void
  clear(): Promise<void>
}

const background = new Set<string>(commands.filter((c) => c.background).map((c) => c.id))
const running = new Set<number>()
let tapped: ((library: string) => void) | null = null
let listening = false

function listen(device: WebDevice) {
  if (listening) return
  listening = true
  device.bus.onActivity(({ key, commandId, done }) => {
    if (done) running.delete(key)
    else if (!background.has(commandId) && !runsByItself(commandId)) running.add(key)
  })
  shell()?.addListener('reminder', ({ library }) => tapped?.(library))
}

export function useReminderTaps(device: WebDevice, sync: SyncController, address: Address) {
  const t = useT()
  const own = device.library.id
  const open = async (library: string) => {
    const other = library === own ? device.library : await device.registry.get(library)
    if (!other) return address.clear()
    address.show(library)
    if (library !== own) await switchAccount(device, other)
  }
  const openAnyway = async (library: string) => {
    if (library === own) location.assign(`/?library=${own}`)
    else await open(library)
  }
  const attempt = (work: Promise<unknown>) =>
    void work.catch((error: unknown) => reportFailure(t, error))
  const offer = (library: string) =>
    toast(t('reminder.waiting'), {
      id: TOAST,
      duration: Infinity,
      action: {
        label: t(library === own ? 'home.startReview' : 'signIn.openLibrary'),
        onClick: () => attempt(openAnyway(library)),
      },
    })
  const follow = useEffectEvent(async (library: string) => {
    const shown = address.review()
    const here = library === own && shown && (await reviewUnderway(device.bus)) === shown
    if (here && !document.querySelector(OPEN_WINDOW)) return void toast.dismiss(TOAST)
    if (await workIsOpen(running)) return void offer(library)
    toast.dismiss(TOAST)
    if (library === own) sync.hideProgress()
    address.renew()
    if (!here) await open(library)
  })
  const start = useEffectEvent((library: string) => {
    if (library !== own) attempt(open(library))
  })
  const onTap = useEffectEvent((library: string) => attempt(follow(library)))
  useEffect(() => {
    if (!shell()) return
    const library = new URLSearchParams(location.search).get('library')
    if (library) start(library)
    tapped = (id) => onTap(id)
    listen(device)
  }, [device])
}
