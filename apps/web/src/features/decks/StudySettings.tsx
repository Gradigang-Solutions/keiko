import type { EffectiveDeckSettings } from '@keiko/core'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@keiko/ui-web/components/collapsible'
import { Input } from '@keiko/ui-web/components/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { ChevronRight } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'

/** A study setting, as decks and presets store them: a value, or null to inherit. */
export type StudyKey = Exclude<keyof EffectiveDeckSettings, never>
export type Own = { [K in StudyKey]?: EffectiveDeckSettings[K] | null }

const STEP = /^[1-9]\d*[mhd]$/

/** A list of steps typed as `1m 10m 1d`; null when one isn't a step. */
export const parseSteps = (text: string): string[] | null => {
  const steps = text
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
  return steps.length > 0 && steps.every((step) => STEP.test(step)) ? steps : null
}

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

/** A text box that commits on Enter or leaving it, when what's typed parses. */
export function Field({
  value,
  parse,
  onCommit,
  className,
  suffix,
  placeholder,
}: {
  value: string
  parse: (text: string) => unknown
  onCommit: (value: unknown) => void
  className?: string
  suffix?: string
  placeholder?: string
}) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const parsed = parse(text)
  const commit = () => {
    if (text === value) return
    if (parsed === null) setText(value)
    else onCommit(parsed)
  }
  return (
    <span className="flex items-center gap-1">
      <Input
        value={text}
        // What's shown unchanged is never wrong (no FSRS parameters: the defaults).
        aria-invalid={text !== value && parsed === null}
        placeholder={placeholder}
        className={className ?? 'h-8 w-20 text-end font-mono text-[12.5px]'}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit()
          if (event.key === 'Escape') setText(value)
        }}
      />
      {suffix && <span className="text-[12px] text-ink-4">{suffix}</span>}
    </span>
  )
}

export const number =
  (min: number, max: number, integer = true) =>
  (text: string) => {
    const value = Number(text.replace(',', '.'))
    if (!Number.isFinite(value) || value < min || value > max) return null
    if (integer && !Number.isInteger(value)) return null
    return value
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
  const sm2: [StudyKey, string, (text: string) => unknown][] = [
    ['startingEase', t('settings.startingEase'), number(1.3, 5, false)],
    ['easyBonus', t('settings.easyBonus'), number(1, 5, false)],
    ['hardMultiplier', t('settings.hardMultiplier'), number(0.5, 3, false)],
    ['intervalModifier', t('settings.intervalModifier'), number(0.1, 5, false)],
    ['lapseMultiplier', t('settings.lapseMultiplier'), number(0, 1, false)],
    ['minimumLapseInterval', t('settings.minimumLapseInterval'), number(1, 365)],
    ['graduatingInterval', t('settings.graduatingInterval'), number(1, 365)],
    ['easyInterval', t('settings.easyInterval'), number(1, 365)],
  ]
  return (
    <div className="flex flex-col">
      {row(
        'newPerDay',
        t('settings.newPerDay'),
        <Field
          value={String(effective.newPerDay)}
          parse={number(0, 9999)}
          onCommit={(v) => onSet('newPerDay', v)}
        />,
      )}
      {row(
        'maxReviewsPerDay',
        t('settings.maxReviewsPerDay'),
        <Field
          value={String(effective.maxReviewsPerDay)}
          parse={number(0, 99999)}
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
            parse={(text) => {
              const v = number(70, 99)(text)
              return v === null ? null : (v as number) / 100
            }}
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
              parse={parseSteps}
              className="h-8 w-32 font-mono text-[12.5px]"
              onCommit={(v) => onSet('learningSteps', v)}
            />,
          )}
          {row(
            'relearningSteps',
            t('settings.relearningSteps'),
            <Field
              value={effective.relearningSteps.join(' ')}
              parse={parseSteps}
              className="h-8 w-32 font-mono text-[12.5px]"
              onCommit={(v) => onSet('relearningSteps', v)}
            />,
          )}
          {row(
            'maxInterval',
            t('settings.maxInterval'),
            <Field
              value={String(effective.maxInterval)}
              parse={number(1, 36500)}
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
                parse={(text) => {
                  if (!text.trim()) return null
                  const weights = text
                    .split(/[\s,]+/)
                    .filter(Boolean)
                    .map(Number)
                  return [17, 19, 21].includes(weights.length) && weights.every(Number.isFinite)
                    ? weights
                    : null
                }}
                className="h-8 w-56 font-mono text-[11.5px]"
                placeholder={t('settings.fsrsDefaults')}
                onCommit={(v) => onSet('fsrsWeights', v)}
              />,
            )}
          {!fsrs &&
            sm2.map(([key, label, parse]) =>
              row(
                key,
                label,
                <Field
                  value={format.number(effective[key] as number)}
                  parse={parse}
                  onCommit={(v) => onSet(key, v)}
                />,
              ),
            )}
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
