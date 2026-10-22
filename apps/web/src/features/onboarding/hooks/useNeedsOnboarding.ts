import { useEffect, useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useQueries } from '@/shared/hooks/read/useQueries'
import type { SyncController } from '@/shared/lib/sync/controller'
import { useSyncView } from '@/shared/hooks/sync/useSyncView'

/**
 * A signed-in library that never synced asks the server first: an account with data waits for its
 * first sync (or shows the app if it can't run), never the step about to be replaced.
 */
export function useNeedsOnboarding(
  controller: SyncController,
  resumed: boolean,
  userId: string | null,
): boolean | 'wait' | undefined {
  const { library } = useDevice()
  const sync = useSyncView(controller)
  // `everSynced` is read here: the sync view hasn't loaded it yet at startup.
  const state = useQueries(
    async (ask) => ({ ...(await ask('onboarding.state.get')), resumed }),
    [],
    [sync.lastSyncedAt, sync.state, resumed],
  )
  // Signing in attaches the library without a reload. The signed-in user stands for the account
  // until the library knows it's attached.
  const owner = library.accountId ?? userId ?? ''
  const [decidedFor, setDecidedFor] = useState<string | null>(null)
  const decided = decidedFor === owner
  const setDecided = () => setDecidedFor(owner)
  const accounts = Boolean(state && (state.signedIn || owner !== ''))
  const server = useAccountHasData(
    owner,
    Boolean(state && accounts && !state.everSynced && !state.setUp),
  )
  if (!state) return undefined
  if (state.setUp) {
    if (!decided) setDecided()
    return false
  }
  if (decided) return true
  const accountComing = !state.signedIn && library.accountId !== null && !state.resumed
  if (accountComing) return 'wait'
  if (accounts && !state.everSynced) {
    if (server === undefined) return 'wait'
    if (server === 'data') {
      // The account's library is coming: never the first-run step for it.
      const stuck = sync.state === 'offline' || sync.state === 'failed' || sync.state === 'blocked'
      if (!stuck && (state.autoSync || sync.state === 'syncing')) return 'wait'
      return false
    }
  }
  setDecided()
  return true
}

function useAccountHasData(
  owner: string,
  asked: boolean,
): 'data' | 'empty' | 'unknown' | undefined {
  const device = useDevice()
  const [answer, setAnswer] = useState<{ owner: string; value: 'data' | 'empty' | 'unknown' }>()
  const known = answer?.owner === owner ? answer.value : undefined
  useEffect(() => {
    if (!asked || known !== undefined) return
    let live = true
    const answered = (value: 'data' | 'empty' | 'unknown') => live && setAnswer({ owner, value })
    device
      .serverStatus()
      .then((status) => answered(status.head > 0 ? 'data' : 'empty'))
      .catch(() => answered('unknown'))
    return () => {
      live = false
    }
  }, [asked, known, owner, device])
  return known
}
