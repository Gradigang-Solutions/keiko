import { Button } from '@keiko/ui-web/components/button'
import { cn } from 'cn'
import { Copy, FileArchive, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { ANKI_TYPES, handImportFile } from '@/features/import'
import { useT } from '@/lib/language'
import { useQueries } from '@/lib/read'
import { type SyncController, useSyncView } from '@/features/sync'
import { useOpenLibraryFile } from '@/components/OpenLibraryFile'

/**
 * Whether the first-run step shows (13 · O2): not done or skipped on this device, and the
 * library is empty (no decks, no import). A library that has something counts as set up. Signed
 * in, a library that never synced first asks the server whether the account holds anything
 * (`wait` meanwhile): an empty account gets the step at once; one with data waits for its first
 * sync to bring it (then decides on what came), or shows the app if that sync can't run, never
 * the step about to be replaced; a server that can't answer (offline) gets the step. A library an
 * account owns whose sign-in isn't recorded on the device yet (just switched to, the session
 * still being looked up: `resumed` false) waits for that first. Once the step shows, it stays
 * until it's done or the library fills.
 */
export function useNeedsOnboarding(
  controller: SyncController,
  resumed: boolean,
  userId: string | null,
): boolean | 'wait' | undefined {
  const { bus, library } = useDevice()
  const sync = useSyncView(controller)
  const state = useQueries(
    async (ask) => {
      const settings = await ask('settings.get', {})
      return {
        onboarded: settings['general.onboarded'] === true,
        empty: (await ask('deck.list')).length === 0 && (await ask('import.list')).length === 0,
        signedIn: Boolean((await ask('account.get'))?.userId),
        auto: settings['sync.auto'] !== false,
        // Read here, not from the sync view: the view hasn't loaded it yet as the app starts.
        everSynced: (await ask('sync.status.get')).lastSyncedAt !== null,
        // Made after the session was looked up: `signedIn` includes what that recorded.
        resumed,
      }
    },
    [],
    [sync.lastSyncedAt, sync.state, resumed],
  )
  // Decided for the library's account: signing in attaches the library made without an account
  // (no reload), and what was decided under the sign-in page doesn't hold for the account's. The
  // account is recorded a moment before the library knows it's attached: the signed-in user
  // stands for it meanwhile.
  const owner = library.accountId ?? userId ?? ''
  const [decidedFor, setDecidedFor] = useState<string | null>(null)
  const decided = decidedFor === owner
  const setDecided = () => setDecidedFor(owner)
  // Something here already: setup is done, whatever happened before.
  useEffect(() => {
    if (state && !state.onboarded && !state.empty) {
      void bus.execute('onboarding.complete').catch(console.error)
    }
  }, [bus, state])
  // An account's library, signed in or about to be (its sign-in not recorded here yet).
  const accounts = Boolean(state && (state.signedIn || owner !== ''))
  const server = useAccountHasData(
    owner,
    Boolean(state && accounts && !state.everSynced && !state.onboarded && state.empty),
  )
  if (!state) return undefined
  if (state.onboarded || !state.empty) {
    if (!decided) setDecided()
    return false
  }
  if (decided) return true
  const accountComing = !state.signedIn && library.accountId !== null && !state.resumed
  if (accountComing) return 'wait'
  if (accounts && !state.everSynced) {
    if (server === undefined) return 'wait'
    if (server === 'data') {
      // The account's library is coming: never the first-run step for it. Once its first sync
      // can't bring it (offline, failed, blocked), the app shows, filling in when one does.
      const stuck = sync.state === 'offline' || sync.state === 'failed' || sync.state === 'blocked'
      if (!stuck && (state.auto || sync.state === 'syncing')) return 'wait'
      return false
    }
  }
  setDecided()
  return true
}

/**
 * Whether the signed-in account's library on the server holds anything (`asked`: only for a
 * library that never synced and is empty here): `data`, `empty`, or `unknown` when the server
 * can't say (offline); undefined while it's asked.
 */
function useAccountHasData(
  owner: string,
  asked: boolean,
): 'data' | 'empty' | 'unknown' | undefined {
  const device = useDevice()
  // The answer for one account: another library's account asks again.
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

type Choice = 'import' | 'library' | 'empty'

/**
 * How to start (13 · O2, MO2): import from Anki (into the import flow), open a Keiko library file
 * (it becomes this library) or start empty. Building with AI waits for `packages/ai`. Choosing
 * one, or skipping, finishes setup on this device.
 */
export function HowToStart() {
  const t = useT()
  const { bus } = useDevice()
  const [choice, setChoice] = useState<Choice>('import')
  const input = useRef<HTMLInputElement>(null)
  const finish = (id: 'onboarding.complete' | 'onboarding.skip') =>
    bus.execute(id).catch((error: unknown) => reportFailure(t, error))
  const library = useOpenLibraryFile(() => void finish('onboarding.complete'))
  const options: {
    value: Choice
    icon: React.ReactNode
    title: string
    body: string
    hint?: string
  }[] = [
    {
      value: 'import',
      icon: <Upload className="size-4" />,
      title: t('onboarding.import'),
      body: t('onboarding.importBody'),
      hint: '.apkg · .colpkg',
    },
    {
      value: 'library',
      icon: <FileArchive className="size-4" />,
      title: t('onboarding.library'),
      body: t('onboarding.libraryBody'),
      hint: '.keiko',
    },
    {
      value: 'empty',
      icon: <Copy className="size-4" />,
      title: t('onboarding.empty'),
      body: t('onboarding.emptyBody'),
    },
  ]
  return (
    <div className="flex min-h-dvh flex-col bg-paper bg-[radial-gradient(ellipse_at_top,var(--accent-soft),transparent_60%)] px-4 pt-[max(env(safe-area-inset-top),1.25rem)] pb-8 sm:px-8">
      <header className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex size-8 items-center justify-center rounded-[8px] bg-brand font-logo text-lg leading-none font-semibold text-[#FAFAF8]"
        >
          稽
        </span>
        <span className="font-serif text-[20px]">Keiko</span>
        <span className="ms-auto flex items-center gap-2 text-[12.5px] text-ink-4">
          <span className="size-1.5 rounded-full bg-brand" />
          <span className="h-1.5 w-5 rounded-full bg-brand" />
          {t('onboarding.step', { step: 2, steps: 2 })}
        </span>
      </header>
      <main className="mx-auto flex w-full max-w-[620px] flex-1 flex-col gap-7 pt-12 sm:pt-16">
        <div className="flex flex-col gap-2">
          <h1 className="font-serif text-[34px] leading-tight tracking-[-0.015em] sm:text-[42px]">
            {t('onboarding.title')}
          </h1>
          <p className="font-serif text-[17px] text-ink-3">{t('onboarding.body')}</p>
        </div>
        <div role="radiogroup" aria-label={t('onboarding.title')} className="flex flex-col gap-3">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={choice === option.value}
              className={cn(
                'flex items-start gap-4 rounded-xl border p-4 text-start sm:p-5',
                choice === option.value
                  ? 'border-brand/50 bg-brand-soft'
                  : 'border-line bg-surface hover:bg-pane',
              )}
              onClick={() => setChoice(option.value)}
            >
              <span
                className={cn(
                  'flex size-10 shrink-0 items-center justify-center rounded-lg',
                  choice === option.value ? 'bg-brand text-on-brand' : 'bg-pane text-ink-3',
                )}
              >
                {option.icon}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[15px] font-semibold">{option.title}</span>
                <span className="text-[13.5px] text-ink-3">{option.body}</span>
                {option.hint && (
                  <span className="font-mono text-[12px] text-ink-4">{option.hint}</span>
                )}
              </span>
              <span
                className={cn(
                  'mt-1 size-4 shrink-0 rounded-full border',
                  choice === option.value ? 'border-[5px] border-brand' : 'border-line',
                )}
              />
            </button>
          ))}
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-3 pt-8">
          <button
            type="button"
            className="text-[14px] text-ink-3 hover:text-ink-1"
            onClick={() => void finish('onboarding.skip')}
          >
            {t('onboarding.skip')}
          </button>
          {choice !== 'empty' ? (
            <Button
              className="ms-auto"
              onClick={() => (choice === 'import' ? input.current?.click() : library.choose())}
            >
              <Upload />
              {t('onboarding.chooseFile')}
            </Button>
          ) : (
            <Button className="ms-auto" onClick={() => void finish('onboarding.complete')}>
              {t('onboarding.start')}
            </Button>
          )}
          <input
            ref={input}
            type="file"
            accept={ANKI_TYPES}
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (!file) return
              // The app opens with the import flow on this file (the dialog picks it up).
              handImportFile(file)
              void finish('onboarding.complete')
            }}
          />
          {library.dialog}
        </div>
      </main>
    </div>
  )
}
