import type { QueryMap } from '@keiko/commands'
import { useEffect, useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useQueries } from '@/shared/hooks/read/useQueries'
import type { SyncController } from '@/shared/lib/sync/controller'
import { useSyncView } from '@/shared/hooks/sync/useSyncView'
import type { SyncView } from '@/shared/lib/sync/view'

type ServerAnswer = 'data' | 'empty' | 'unknown'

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
  const accounts = Boolean(state && (state.signedIn || owner !== ''))
  const server = useAccountHasData(
    owner,
    Boolean(state && accounts && !state.everSynced && !state.setUp),
  )
  if (!state) return undefined
  const attached = library.accountId !== null
  const needed =
    decided && !state.setUp ? true : firstRun({ state, sync, server, accounts, attached })
  if (!decided && (state.setUp || needed === true)) setDecidedFor(owner)
  return needed
}

function firstRun({
  state,
  sync,
  server,
  accounts,
  attached,
}: {
  state: QueryMap['onboarding.state.get']['result'] & { resumed: boolean }
  sync: SyncView
  server: ServerAnswer | undefined
  accounts: boolean
  attached: boolean
}): boolean | 'wait' {
  if (state.setUp) return false
  if (!state.signedIn && attached && !state.resumed) return 'wait'
  if (!accounts || state.everSynced) return true
  if (server === undefined) return 'wait'
  if (server !== 'data') return true
  // The account's library is coming: never the first-run step for it.
  const stuck = sync.state === 'offline' || sync.state === 'failed' || sync.state === 'blocked'
  return !stuck && (state.autoSync || sync.state === 'syncing') ? 'wait' : false
}

function useAccountHasData(owner: string, asked: boolean): ServerAnswer | undefined {
  const device = useDevice()
  const [answer, setAnswer] = useState<{ owner: string; value: ServerAnswer }>()
  const known = answer?.owner === owner ? answer.value : undefined
  useEffect(() => {
    if (!asked || known !== undefined) return
    let live = true
    const answered = (value: ServerAnswer) => live && setAnswer({ owner, value })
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
