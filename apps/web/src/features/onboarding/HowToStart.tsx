import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { Copy, FileArchive, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { useRun } from '@/lib/errors'
import { ANKI_TYPES, handImportFile } from '@/features/importExport'
import { useT } from '@/lib/language'
import { useQueries } from '@/lib/read'
import type { SyncController } from '@/lib/sync/controller'
import { useSyncView } from '@/lib/sync/view'
import { useOpenLibraryFile } from '@/components/OpenLibraryFile'
import { TextLink } from '@/components/buttons/TextLink'
import { IconTile } from '@/components/controls/IconTile'
import { OptionText } from '@/components/forms/OptionText'
import { PageHeader } from '@/components/page/PageHeader'
import { Frame } from './Frame'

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

type Choice = 'import' | 'library' | 'empty'

export function HowToStart() {
  const t = useT()
  const run = useRun()
  const [choice, setChoice] = useState<Choice>('import')
  const input = useRef<HTMLInputElement>(null)
  const library = useOpenLibraryFile(() => run('onboarding.complete'))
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
    <Frame step={2} steps={2}>
      <PageHeader size="display" title={t('onboarding.title')} lead={t('onboarding.body')} />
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
            <IconTile
              icon={option.icon}
              size="lg"
              tone={choice === option.value ? 'brand' : 'muted'}
            />
            <OptionText size="md" title={option.title} body={option.body} className="flex-1">
              {option.hint && <span className="font-mono text-meta text-ink-4">{option.hint}</span>}
            </OptionText>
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
        <TextLink tone="muted" onClick={() => run('onboarding.skip')}>
          {t('onboarding.skip')}
        </TextLink>
        {choice === 'import' || choice === 'library' ? (
          <Button
            className="ms-auto"
            onClick={() => (choice === 'import' ? input.current?.click() : library.choose())}
          >
            <Upload />
            {t('onboarding.chooseFile')}
          </Button>
        ) : (
          <Button className="ms-auto" onClick={() => run('onboarding.complete')}>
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
            handImportFile(file)
            run('onboarding.complete')
          }}
        />
        {library.dialog}
      </div>
    </Frame>
  )
}
