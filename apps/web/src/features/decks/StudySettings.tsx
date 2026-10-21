import { presetSettings, type EffectiveDeckSettings } from '@keiko/core'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@keiko/ui-web/components/collapsible'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { ChevronRight } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { Field, listOf, numberOf } from '@/components/StudyField'

/** A study setting, as decks and presets store them: a value, or null to inherit. */
export type StudyKey = Exclude<keyof EffectiveDeckSettings, never>
export type Own = { [K in StudyKey]?: EffectiveDeckSettings[K] | null }

/**
 * A setting's row: its label, the value in effect (its own or inherited, marked so), an editor,
 * and "Use inherited" when it has its own.
 */
function Row({
  label,
  inherited,
  onInherit,
  children,
}: {
  label: string
  inherited: boolean
  onInherit: () => void
  children: ReactNode
}) {
  const t = useT()
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-soft py-1.5 last:border-b-0">
      <span className="text-[13px] text-ink-2">{label}</span>
      <span className="ms-auto flex items-center gap-2">
        {inherited ? (
          <span className="text-[11.5px] text-ink-4">{t('settings.inherited')}</span>
        ) : (
          <button
            type="button"
            className="text-[11.5px] text-brand-text hover:underline"
            onClick={onInherit}
          >
            {t('settings.useInherited')}
          </button>
        )}
        {children}
      </span>
    </div>
  )
}

/**
 * Study settings (05 §4), for a deck's overrides or a preset's own values: each shows the value
 * in effect, its own or inherited (from its preset, its parent deck or the Review settings), and
 * changing one sets it here only. Advanced scheduling is collapsed.
 */
export function StudySettings({
  effective,
  own,
  onSet,
}: {
  effective: EffectiveDeckSettings
  own: Own
  onSet: (key: StudyKey, value: unknown) => void
}) {
  const t = useT()
  const format = useFormat()
  const [advanced, setAdvanced] = useState(false)
  const inherited = (key: StudyKey) => own[key] === null || own[key] === undefined
  const row = (key: StudyKey, label: string, editor: ReactNode) => (
    <Row key={key} label={label} inherited={inherited(key)} onInherit={() => onSet(key, null)}>
      {editor}
    </Row>
  )
  const fsrs = effective.scheduler === 'fsrs'
  // What's typed is checked by the setting's own schema (its bounds), as the command checks it.
  const parse = (key: StudyKey) => numberOf(presetSettings.shape[key])
  const sm2: [StudyKey, string][] = [
    ['startingEase', t('settings.startingEase')],
    ['easyBonus', t('settings.easyBonus')],
    ['hardMultiplier', t('settings.hardMultiplier')],
    ['intervalModifier', t('settings.intervalModifier')],
    ['lapseMultiplier', t('settings.lapseMultiplier')],
    ['minimumLapseInterval', t('settings.minimumLapseInterval')],
    ['graduatingInterval', t('settings.graduatingInterval')],
    ['easyInterval', t('settings.easyInterval')],
  ]
  return (
    <div className="flex flex-col">
      {row(
        'newPerDay',
        t('settings.newPerDay'),
        <Field
          value={String(effective.newPerDay)}
          parse={parse('newPerDay')}
          onCommit={(v) => onSet('newPerDay', v)}
        />,
      )}
      {row(
        'maxReviewsPerDay',
        t('settings.maxReviewsPerDay'),
        <Field
          value={String(effective.maxReviewsPerDay)}
          parse={parse('maxReviewsPerDay')}
          onCommit={(v) => onSet('maxReviewsPerDay', v)}
        />,
      )}
      {row(
        'scheduler',
        t('settings.scheduler'),
        <Select value={effective.scheduler} onValueChange={(v) => onSet('scheduler', v)}>
          <SelectTrigger className="h-8 w-28 text-[12.5px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="fsrs">FSRS</SelectItem>
            <SelectItem value="sm2">SM-2</SelectItem>
          </SelectContent>
        </Select>,
      )}
      {fsrs &&
        row(
          'desiredRetention',
          t('settings.retention'),
          <Field
            value={String(Math.round(effective.desiredRetention * 100))}
            parse={numberOf(presetSettings.shape.desiredRetention, 0.01)}
            onCommit={(v) => onSet('desiredRetention', v)}
            suffix="%"
          />,
        )}
      {row(
        'order',
        t('settings.order'),
        <Select value={effective.order} onValueChange={(v) => onSet('order', v)}>
          <SelectTrigger className="h-8 w-40 text-[12.5px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(['reviewsFirst', 'newFirst', 'mixed'] as const).map((order) => (
              <SelectItem key={order} value={order}>
                {t(`settings.order.${order}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>,
      )}
      <Collapsible open={advanced} onOpenChange={setAdvanced} className="mt-2">
        <CollapsibleTrigger className="flex items-center gap-1.5 py-1.5 text-[12.5px] font-medium text-ink-3">
          <ChevronRight
            className={`size-3.5 transition-transform rtl:-scale-x-100 ${advanced ? 'rotate-90' : ''}`}
          />
          {t('settings.advanced')}
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col">
          {row(
            'learningSteps',
            t('settings.learningSteps'),
            <Field
              value={effective.learningSteps.join(' ')}
              parse={listOf(presetSettings.shape.learningSteps)}
              className="h-8 w-32 font-mono text-[12.5px]"
              onCommit={(v) => onSet('learningSteps', v)}
            />,
          )}
          {row(
            'relearningSteps',
            t('settings.relearningSteps'),
            <Field
              value={effective.relearningSteps.join(' ')}
              parse={listOf(presetSettings.shape.relearningSteps)}
              className="h-8 w-32 font-mono text-[12.5px]"
              onCommit={(v) => onSet('relearningSteps', v)}
            />,
          )}
          {row(
            'maxInterval',
            t('settings.maxInterval'),
            <Field
              value={String(effective.maxInterval)}
              parse={parse('maxInterval')}
              onCommit={(v) => onSet('maxInterval', v)}
              suffix={t('settings.days')}
            />,
          )}
          {fsrs &&
            row(
              'fsrsWeights',
              t('settings.fsrsWeights'),
              <Field
                value={(effective.fsrsWeights ?? []).join(', ')}
                parse={listOf(presetSettings.shape.fsrsWeights, Number)}
                className="h-8 w-56 font-mono text-[11.5px]"
                placeholder={t('settings.fsrsDefaults')}
                onCommit={(v) => onSet('fsrsWeights', v)}
              />,
            )}
          {!fsrs &&
            sm2.map(([key, label]) =>
              row(
                key,
                label,
                <Field
                  value={format.number(effective[key] as number)}
                  parse={parse(key)}
                  onCommit={(v) => onSet(key, v)}
                />,
              ),
            )}
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
