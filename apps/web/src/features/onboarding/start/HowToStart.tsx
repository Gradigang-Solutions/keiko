import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { Copy, FileArchive, Upload } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useRun } from '@/lib/device/errors'
import { ANKI_TYPES, handImportFile } from '@/features/importExport'
import { useT } from '@/lib/i18n/useT'
import { TextLink } from '@/components/buttons/TextLink'
import { IconTile } from '@/components/controls/IconTile'
import { OptionText } from '@/components/forms/OptionText'
import { PageHeader } from '@/components/page/PageHeader'
import { OpeningLibrary } from '../OpeningLibrary'
import { useOpenLibraryFile } from '../useOpenLibraryFile'

type Choice = 'import' | 'library' | 'empty'

/** "How do you want to start": import from Anki, open a Keiko library, or start empty. */
export function HowToStart() {
  const t = useT()
  const run = useRun()
  const [choice, setChoice] = useState<Choice>('import')
  const input = useRef<HTMLInputElement>(null)
  const library = useOpenLibraryFile(() => run('onboarding.complete'))
  const options: {
    value: Choice
    icon: ReactNode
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
    <>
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
        <OpeningLibrary opener={library.opener} />
      </div>
    </>
  )
}
