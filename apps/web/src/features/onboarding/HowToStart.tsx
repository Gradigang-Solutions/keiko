import { Button } from '@keiko/ui-web/components/button'
import { cn } from 'cn'
import { Copy, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { ANKI_TYPES, handImportFile } from '@/features/import/ImportDialog'
import { useT } from '@/lib/language'
import { useRead } from '@/lib/read'
import { useSyncView, type SyncController } from '@/features/sync/controller'

/**
 * Whether the first-run step shows (13 · O2): not done or skipped on this device, and the
 * library is empty (no decks, no import). A library that has something counts as set up. Signed
 * in, a library that never synced waits (`wait`) while its first sync runs or is about to run on
 * its own, as the account's library may arrive with it; once that attempt is over (or automatic
 * sync is off), it decides. A library an account owns whose sign-in isn't recorded on the
 * device yet (just switched to, the session still being looked up: `resumed` false) waits for
 * that first. Decided, it never waits again this session, so neither screen replaces the other
 * while it's in use.
 */
export function useNeedsOnboarding(
  controller: SyncController,
  resumed: boolean,
): boolean | 'wait' | undefined {
  const { bus, library } = useDevice()
  const sync = useSyncView(controller)
  const state = useRead(
    async ({ synced, local, settings }) => ({
      onboarded: await settings.get('general.onboarded'),
      empty:
        !(await synced.all('decks')).some((deck) => !deck.deleted) &&
        (await synced.all('imports')).length === 0,
      signedIn: Boolean((await local.get('account', 'device'))?.userId),
      auto: (await settings.get('sync.auto')) !== false,
      // Read here, not from the sync view: the view hasn't loaded it yet as the app starts.
      everSynced: (await bus.query('sync.status.get')).lastSyncedAt !== null,
      // Made after the session was looked up: `signedIn` includes what that recorded.
      resumed,
    }),
    [],
    [sync.lastSyncedAt, sync.state, resumed],
  )
  const [decided, setDecided] = useState(false)
  // Something here already: setup is done, whatever happened before.
  useEffect(() => {
    if (state && !state.onboarded && !state.empty) {
      void bus.execute('onboarding.complete').catch(console.error)
    }
  }, [bus, state])
  if (!state) return undefined
  if (state.onboarded || !state.empty) {
    if (!decided) setDecided(true)
    return false
  }
  const accountComing = !state.signedIn && library.accountId !== null && !state.resumed
  const firstSyncComing =
    state.signedIn &&
    !state.everSynced &&
    (sync.state === 'syncing' ||
      // Synced, and this read not caught up yet.
      sync.lastSyncedAt !== null ||
      (state.auto && !sync.tried && sync.dialog === null))
  if ((accountComing || firstSyncComing) && !decided) return 'wait'
  if (!decided) setDecided(true)
  return true
}

type Choice = 'import' | 'empty'

/**
 * How to start (13 · O2, MO2): import from Anki (into the import flow) or start empty. Building
 * with AI waits for `packages/ai`. Choosing either, or skipping, finishes setup on this device.
 */
export function HowToStart() {
  const t = useT()
  const { bus } = useDevice()
  const [choice, setChoice] = useState<Choice>('import')
  const input = useRef<HTMLInputElement>(null)
  const finish = (id: 'onboarding.complete' | 'onboarding.skip') =>
    bus.execute(id).catch((error: unknown) => reportFailure(t, error))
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
                  choice === option.value ? 'bg-brand text-white' : 'bg-pane text-ink-3',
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
          {choice === 'import' ? (
            <Button className="ms-auto" onClick={() => input.current?.click()}>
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
        </div>
      </main>
    </div>
  )
}
