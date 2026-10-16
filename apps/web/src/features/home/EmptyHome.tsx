import { cn } from 'cn'
import { ChevronRight, Plus, Upload } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { ANKI_TYPES, handImportFile } from '@/features/import'

/**
 * Home with no cards yet (01 · E1, ME1): ways to start (import from Anki, a deck of your own;
 * building with AI comes with `packages/ai`) and how Keiko works, in three steps. Import goes
 * straight to the file picker, and the import flow opens on the file chosen.
 */
export function EmptyHome() {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
  const input = useRef<HTMLInputElement>(null)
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
      run: () => input.current?.click(),
      main: true,
    },
    {
      key: 'deck',
      icon: <Plus className="size-4" />,
      title: t('home.emptyDeck'),
      body: t('home.emptyDeckBody'),
      run: () => void bus.execute('ui.newDeck.open').catch(console.error),
    },
  ]
  const steps: [string, string][] = [
    [t('home.how1'), t('home.how1Body')],
    [t('home.how2'), t('home.how2Body')],
    [t('home.how3'), t('home.how3Body')],
  ]
  return (
    <>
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
          void bus.execute('ui.import.open').catch(console.error)
        }}
      />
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
                    way.main ? 'bg-brand text-white' : 'bg-pane text-ink-3',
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
        <div className="grid gap-3 sm:grid-cols-2">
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
                  way.main ? 'bg-brand text-white' : 'bg-pane text-ink-3',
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
