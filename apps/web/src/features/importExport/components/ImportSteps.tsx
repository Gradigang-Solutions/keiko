import { Progress } from '@keiko/ui-web/components/progress'
import { Info } from 'lucide-react'
import { DropZone } from '@/shared/ui/forms/DropZone'
import { FormError } from '@/shared/ui/forms/FormError'
import { useT } from '@/shared/hooks/i18n/useT'
import { ANKI_TYPES } from '../lib/handedFile'
import { ChooseDecks } from './import/steps/ChooseDecks'
import { DoneStep } from './import/steps/DoneStep'
import { InspectStep } from './import/steps/InspectStep'
import type { ImportFlow } from '../hooks/useImport'

export function ImportSteps({ flow }: { flow: ImportFlow }) {
  const t = useT()
  const { step, progress } = flow
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {step.kind === 'choose' && (
        <DropZone
          title={t('import.drop')}
          detail={t('import.dropDetail')}
          accept={ANKI_TYPES}
          multiple={false}
          onFiles={(chosen) => chosen[0] && void flow.read(chosen[0])}
        />
      )}
      {step.kind === 'reading' && (
        <p className="py-8 text-center text-body text-ink-3">
          {t('import.reading', { name: step.name })}
        </p>
      )}
      {step.kind === 'inspect' && <InspectStep file={step.file} inspection={step.inspection} />}
      {step.kind === 'decks' && (
        <ChooseDecks
          inspection={step.inspection}
          onImport={(sourceDecks) =>
            void flow.start(crypto.randomUUID(), {
              blobId: step.blobId,
              name: step.file.name,
              sourceDecks,
            })
          }
          onBack={() => flow.setStep({ ...step, kind: 'inspect' })}
        />
      )}
      {step.kind === 'running' && (
        <div className="flex flex-col gap-3 py-4">
          <Progress
            value={progress && progress.total ? (100 * progress.done) / progress.total : 0}
          />
          <p className="text-body text-ink-2">
            {progress
              ? t('import.progress', { done: progress.done, total: progress.total })
              : t('import.starting')}
          </p>
          <p className="flex items-start gap-2 text-ui text-ink-4">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            {t('import.keepUsing')}
          </p>
        </div>
      )}
      {step.kind === 'done' && <DoneStep importId={step.importId} onClose={flow.close} />}
      {step.kind === 'failed' && <FormError className="py-6">{step.message}</FormError>}
    </div>
  )
}
