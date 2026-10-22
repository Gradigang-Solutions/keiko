import { cn } from '@keiko/ui-web/lib/utils'
import { FileArchive, Plus, Sparkle, Upload } from 'lucide-react'
import type { ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useSettingValue } from '@/lib/read'
import { useOpenLibraryFile } from '@/components/OpenLibraryFile'
import { reportFailure, useRun } from '@/lib/errors'
import { IconTile } from '@/components/controls/IconTile'
import { OptionText } from '@/components/forms/OptionText'
import { Panel } from '@/components/panel/Panel'
import { PanelGrid } from '@/components/panel/PanelGrid'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { ItemRow } from '@/components/rows/ItemRow'
import { ListRow } from '@/components/rows/ListRow'

export function EmptyHome() {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
  const run = useRun()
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
      run: () => run('ui.import.open'),
      main: true,
    },
    {
      key: 'deck',
      icon: <Plus className="size-4" />,
      title: t('home.emptyDeck'),
      body: t('home.emptyDeckBody'),
      run: () => run('ui.newDeck.open'),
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
                .catch((error: unknown) => reportFailure(t, error))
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
        <Panel as="ul" clip="hidden">
          {ways.map((way) => (
            <ListRow as="li" key={way.key}>
              <ItemRow
                icon={<IconTile icon={way.icon} size="md" tone={way.main ? 'brand' : 'muted'} />}
                title={way.title}
                meta={way.body}
                chevron
                onClick={way.run}
              />
            </ListRow>
          ))}
        </Panel>
      ) : (
        <PanelGrid cols={3} at="sm" gap={3}>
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
              <IconTile icon={way.icon} size="md" tone={way.main ? 'brand' : 'muted'} />
              <OptionText size="md" title={way.title} body={way.body} />
            </button>
          ))}
        </PanelGrid>
      )}
      <Panel as="section" pad="normal">
        <PanelTitle size="body" title={t('home.how')} />
        <ol className="grid gap-5 sm:grid-cols-3">
          {steps.map(([title, body], i) => (
            <li key={title} className="flex gap-3">
              <span className="font-mono text-ui text-brand-text">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="flex flex-col gap-1">
                <span className="text-body font-semibold">{title}</span>
                <span className="text-ui text-ink-3">{body}</span>
              </span>
            </li>
          ))}
        </ol>
      </Panel>
    </>
  )
}
