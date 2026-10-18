import { cn } from 'cn'
import { ChevronRight, FileArchive, Plus, Sparkle, Upload } from 'lucide-react'
import type { ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useSettingValue } from '@/lib/read'
import { useOpenLibraryFile } from '@/components/OpenLibraryFile'

/**
 * Home with no cards yet (01 · E1, ME1): ways to start (import from Anki, a deck of your own,
 * building one with AI while it's on, a Keiko library file) and how Keiko works, in three steps.
 */
export function EmptyHome() {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
  const library = useOpenLibraryFile()
  const ai = useSettingValue('ai.enabled') === true
  const ways: {
    key: string
    icon: ReactNode
    title: string
    body: string
    run: () => void
    main?: boolean
  }[] = [
    {
      key: 'import',
      icon: <Upload className="size-4" />,
      title: t('onboarding.import'),
      body: t('home.emptyImportBody'),
      run: () => void bus.execute('ui.import.open').catch(console.error),
      main: true,
    },
    {
      key: 'deck',
      icon: <Plus className="size-4" />,
      title: t('home.emptyDeck'),
      body: t('home.emptyDeckBody'),
      run: () => void bus.execute('ui.newDeck.open').catch(console.error),
    },
    ...(ai
      ? [
          {
            key: 'ai',
            icon: <Sparkle className="size-4" />,
            title: t('home.emptyAi'),
            body: t('home.emptyAiBody'),
            run: () => {
              const chatId = crypto.randomUUID()
              void bus
                .execute('ai.deck.draft', { chatId })
                .then(() => bus.execute('nav.ai.open', { chatId }))
                .catch(console.error)
            },
          },
        ]
      : []),
    {
      key: 'library',
      icon: <FileArchive className="size-4" />,
      title: t('onboarding.library'),
      body: t('onboarding.libraryBody'),
      run: library.choose,
    },
  ]
  const steps: [string, string][] = [
    [t('home.how1'), t('home.how1Body')],
    [t('home.how2'), t('home.how2Body')],
    [t('home.how3'), t('home.how3Body')],
  ]
  return (
    <>
      {library.dialog}
      {phone ? (
        <ul className="overflow-hidden rounded-xl border border-line bg-surface">
          {ways.map((way) => (
            <li key={way.key} className="border-b border-line-soft last:border-0">
              <button
                type="button"
                className="flex w-full items-center gap-3 px-4 py-3.5 text-start"
                onClick={way.run}
              >
                <span
                  className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-lg',
                    way.main ? 'bg-brand text-on-brand' : 'bg-pane text-ink-3',
                  )}
                >
                  {way.icon}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[15px] font-medium">{way.title}</span>
                  <span className="text-[13px] text-ink-3">{way.body}</span>
                </span>
                <ChevronRight className="size-4 text-ink-4 rtl:-scale-x-100" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          {ways.map((way) => (
            <button
              key={way.key}
              type="button"
              className={cn(
                'flex flex-col gap-2.5 rounded-xl border p-5 text-start',
                way.main ? 'border-brand/40 bg-brand-soft' : 'border-line bg-surface hover:bg-pane',
              )}
              onClick={way.run}
            >
              <span
                className={cn(
                  'flex size-9 items-center justify-center rounded-lg',
                  way.main ? 'bg-brand text-on-brand' : 'bg-pane text-ink-3',
                )}
              >
                {way.icon}
              </span>
              <span className="text-[15px] font-semibold">{way.title}</span>
              <span className="text-[13.5px] text-ink-3">{way.body}</span>
            </button>
          ))}
        </div>
      )}
      <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface px-6 py-5">
        <h2 className="text-[14px] font-semibold text-ink-2">{t('home.how')}</h2>
        <ol className="grid gap-5 sm:grid-cols-3">
          {steps.map(([title, body], i) => (
            <li key={title} className="flex gap-3">
              <span className="font-mono text-[12.5px] text-brand-text">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="flex flex-col gap-1">
                <span className="text-[14px] font-semibold">{title}</span>
                <span className="text-[13px] text-ink-3">{body}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
