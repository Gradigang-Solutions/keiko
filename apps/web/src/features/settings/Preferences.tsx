import { interfaceLanguages } from '@keiko/core'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { Switch } from '@keiko/ui-web/components/switch'
import { accents, type AccentName } from '@keiko/tokens'
import { cn } from 'cn'
import { Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { Group, Row, Segmented, SettingsPage, useSetting } from './rows'
import { parseSteps } from '@/lib/decks'
import { Field, number } from '@/components/StudyField'

/** A language's own name ("Français", "日本語"). */
function ownName(language: string): string {
  const name = new Intl.DisplayNames([language], { type: 'language' }).of(language) ?? language
  return name.charAt(0).toLocaleUpperCase(language) + name.slice(1)
}

/** The hours a study day can start at. */
const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`)

/** A setting's dropdown: the value shown, the options to pick. */
export function Choice<V extends string>({
  id,
  value,
  options,
  onChange,
  mono = false,
}: {
  id?: string
  value: V | undefined
  options: readonly { value: V; label: string }[]
  onChange: (value: V) => void
  mono?: boolean
}) {
  return (
    <Select value={value ?? ''} onValueChange={(v) => onChange(v as V)}>
      <SelectTrigger id={id} size="sm" className={cn('min-w-28', mono && 'font-mono')}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** General (08d): language and region, startup. Reminders wait for notifications. */
export function GeneralSettings() {
  const t = useT()
  const intl = useIntl()
  const [language, setLanguage] = useSetting('general.language')
  const [weekStart, setWeekStart] = useSetting('general.weekStart')
  const [dayStart, setDayStart] = useSetting('general.dayStart')
  const [startScreen, setStartScreen] = useSetting('general.startScreen')
  const [resume, setResume] = useSetting('general.resumeSession')
  // Day names in the interface's language: 2024-01-01 was a Monday.
  const dayName = (offset: number) =>
    intl.formatDate(Date.UTC(2024, 0, 1 + offset), { weekday: 'long', timeZone: 'UTC' })
  return (
    <SettingsPage title={t('settings.general')}>
      <Group title={t('settings.group.language')}>
        <Row
          label={t('settings.language')}
          description={t('settings.languageBody')}
          htmlFor="setting-language"
        >
          <Choice
            id="setting-language"
            value={language}
            onChange={setLanguage}
            options={[
              { value: 'system', label: t('settings.system') },
              ...interfaceLanguages.map((l) => ({ value: l, label: ownName(l) })),
            ]}
          />
        </Row>
        <Row
          label={t('settings.weekStart')}
          description={t('settings.weekStartBody')}
          htmlFor="setting-week"
        >
          <Choice
            id="setting-week"
            value={weekStart}
            onChange={setWeekStart}
            options={[
              { value: 'monday', label: dayName(0) },
              { value: 'sunday', label: dayName(6) },
              { value: 'saturday', label: dayName(5) },
            ]}
          />
        </Row>
        <Row
          label={t('settings.dayStart')}
          description={t('settings.dayStartBody')}
          htmlFor="setting-day"
        >
          <Choice
            id="setting-day"
            mono
            value={dayStart}
            onChange={setDayStart}
            options={(dayStart && !HOURS.includes(dayStart) ? [dayStart, ...HOURS] : HOURS).map(
              (h) => ({ value: h, label: h }),
            )}
          />
        </Row>
      </Group>
      <Group title={t('settings.group.startup')}>
        <Row
          label={t('settings.startScreen')}
          description={t('settings.startScreenBody')}
          htmlFor="setting-start"
        >
          <Choice
            id="setting-start"
            value={startScreen}
            onChange={setStartScreen}
            options={[
              { value: 'home', label: t('screen.home') },
              { value: 'decks', label: t('screen.decks') },
              { value: 'topics', label: t('screen.topics') },
              { value: 'lastScreen', label: t('settings.lastScreen') },
            ]}
          />
        </Row>
        <Row
          label={t('settings.resumeSession')}
          description={t('settings.resumeSessionBody')}
          htmlFor="setting-resume"
        >
          <Switch id="setting-resume" checked={resume ?? false} onCheckedChange={setResume} />
        </Row>
      </Group>
    </SettingsPage>
  )
}

/** The desired retention: a slider and its value, saved when the slider is let go. */
function RetentionSlider() {
  const t = useT()
  const format = useFormat()
  const [retention, setRetention] = useSetting('review.retention')
  const [shown, setShown] = useState<number | null>(null)
  useEffect(() => setShown(null), [retention])
  const value = shown ?? retention ?? 0.9
  const commit = () => {
    if (shown !== null && shown !== retention) setRetention(shown)
  }
  return (
    <>
      <input
        id="setting-retention"
        type="range"
        min={0.7}
        max={0.99}
        step={0.01}
        value={value}
        aria-valuetext={format.percent(value)}
        className="w-40 accent-[var(--accent)]"
        onChange={(event) => setShown(Number(event.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span
        aria-label={t('settings.retention')}
        className="w-14 rounded-md border border-line px-2 py-1 text-center font-mono text-[12.5px]"
      >
        {format.percent(value)}
      </span>
    </>
  )
}

/** Review (08a): the scheduling defaults every deck inherits, and the review screen. */
export function ReviewSettings() {
  const t = useT()
  const [scheduler, setScheduler] = useSetting('review.scheduler')
  const [steps, setSteps] = useSetting('review.learningSteps')
  const [maxInterval, setMaxInterval] = useSetting('review.maxInterval')
  const [bury, setBury] = useSetting('review.buryRelated')
  const [learnAhead, setLearnAhead] = useSetting('review.learnAhead')
  const [showIntervals, setShowIntervals] = useSetting('review.showIntervals')
  const [autoplay, setAutoplay] = useSetting('review.autoplayAudio')
  return (
    <SettingsPage title={t('settings.review')} subtitle={t('settings.reviewBody')}>
      <Group title={t('settings.group.scheduling')} caption={t('settings.group.schedulingBody')}>
        <Row label={t('settings.scheduler')} description={t('settings.schedulerBody')}>
          <Segmented
            label={t('settings.scheduler')}
            value={scheduler}
            onChange={setScheduler}
            options={[
              { value: 'fsrs', label: 'FSRS' },
              { value: 'sm2', label: 'SM-2' },
            ]}
          />
        </Row>
        <Row
          label={t('settings.retention')}
          description={t('settings.retentionBody')}
          htmlFor="setting-retention"
        >
          <RetentionSlider />
        </Row>
        <Row label={t('settings.learningSteps')} description={t('settings.learningStepsBody')}>
          {steps && (
            <Field
              value={steps.join(' ')}
              parse={parseSteps}
              onCommit={(value) => setSteps(value as string[])}
              className="h-8 w-28 text-end font-mono text-[12.5px]"
            />
          )}
        </Row>
        <Row label={t('settings.maxInterval')} description={t('settings.maxIntervalBody')}>
          {maxInterval !== undefined && (
            <Field
              value={String(maxInterval)}
              parse={number(1, 36500)}
              onCommit={(value) => setMaxInterval(value as number)}
              suffix={t('settings.days')}
            />
          )}
        </Row>
        <Row
          label={t('settings.buryRelated')}
          description={t('settings.buryRelatedBody')}
          htmlFor="setting-bury"
        >
          <Switch id="setting-bury" checked={bury ?? false} onCheckedChange={setBury} />
        </Row>
        <Row label={t('settings.learnAhead')} description={t('settings.learnAheadBody')}>
          {learnAhead !== undefined && (
            <Field
              value={String(learnAhead)}
              parse={number(0, 120)}
              onCommit={(value) => setLearnAhead(value as number)}
              suffix={t('settings.minutes')}
            />
          )}
        </Row>
      </Group>
      <Group
        title={t('settings.group.reviewScreen')}
        caption={t('settings.group.reviewScreenBody')}
      >
        <Row
          label={t('settings.showIntervals')}
          description={t('settings.showIntervalsBody')}
          htmlFor="setting-intervals"
        >
          <Switch
            id="setting-intervals"
            checked={showIntervals ?? false}
            onCheckedChange={setShowIntervals}
          />
        </Row>
        <Row
          label={t('settings.autoplayAudio')}
          description={t('settings.autoplayAudioBody')}
          htmlFor="setting-autoplay"
        >
          <Switch id="setting-autoplay" checked={autoplay ?? true} onCheckedChange={setAutoplay} />
        </Row>
        <Row label={t('settings.sidePanel')} description={t('settings.sidePanelBody')}>
          <span className="text-[13px] text-ink-2">{t('settings.overlay')}</span>
          <span className="flex items-center gap-1 text-[12px] text-ink-4">
            <Lock className="size-3" />
            {t('settings.alwaysOn')}
          </span>
        </Row>
      </Group>
    </SettingsPage>
  )
}

/** A small picture of the app in a theme. */
function ThemePane({ dark }: { dark: boolean }) {
  return (
    <span className={cn('flex flex-1 gap-1.5 p-2', dark ? 'bg-[#16161b]' : 'bg-[#f7f7f4]')}>
      <span className="flex w-1/3 flex-col gap-1">
        <span className="h-1 w-3/4 rounded-full bg-[var(--accent)]" />
        <span className={cn('h-1 rounded-full', dark ? 'bg-white/15' : 'bg-black/10')} />
        <span className={cn('h-1 rounded-full', dark ? 'bg-white/15' : 'bg-black/10')} />
      </span>
      <span className="flex flex-1 flex-col gap-1.5">
        <span className={cn('h-1.5 w-2/3 rounded-full', dark ? 'bg-white/30' : 'bg-black/30')} />
        <span
          className={cn(
            'h-6 rounded border',
            dark ? 'border-white/10 bg-white/5' : 'border-black/10 bg-white',
          )}
        />
        <span className="h-1.5 w-1/2 rounded-full bg-[var(--accent)]" />
      </span>
    </span>
  )
}

/** A theme's choice: a small picture of the app in it, and its name. */
function ThemeCard({
  theme,
  label,
  selected,
  onSelect,
}: {
  theme: 'light' | 'dark' | 'system'
  label: string
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      className={cn(
        'flex min-w-[150px] flex-1 flex-col gap-2.5 rounded-xl border p-2.5 text-start',
        selected ? 'border-brand/50 bg-brand-soft' : 'border-line hover:bg-pane',
      )}
      onClick={onSelect}
    >
      <span className="flex h-[84px] overflow-hidden rounded-lg border border-line">
        {theme === 'system' ? (
          <>
            <ThemePane dark={false} />
            <ThemePane dark />
          </>
        ) : (
          <ThemePane dark={theme === 'dark'} />
        )}
      </span>
      <span className="flex items-center gap-2 px-1 text-[13.5px]">
        <span
          className={cn(
            'size-3.5 rounded-full border',
            selected ? 'border-[4px] border-brand' : 'border-line',
          )}
        />
        {label}
      </span>
    </button>
  )
}

/** Appearance (08e): theme, accent, the card's text, the interface. */
export function AppearanceSettings() {
  const t = useT()
  const [theme, setTheme] = useSetting('appearance.theme')
  const [accent, setAccent] = useSetting('appearance.accent')
  const [black, setBlack] = useSetting('appearance.pureBlack')
  const [size, setSize] = useSetting('appearance.cardTextSize')
  const [font, setFont] = useSetting('appearance.cardFont')
  const [density, setDensity] = useSetting('appearance.density')
  const [motion, setMotion] = useSetting('appearance.reduceMotion')
  const accentNames: Record<AccentName, string> = {
    fuji: t('settings.accent.fuji'),
    aiIro: t('settings.accent.aiIro'),
    ruri: t('settings.accent.ruri'),
    aotake: t('settings.accent.aotake'),
  }
  return (
    <SettingsPage title={t('settings.appearance')}>
      <Group title={t('settings.group.theme')}>
        <div
          role="radiogroup"
          aria-label={t('settings.group.theme')}
          className="flex flex-wrap gap-3 p-3"
        >
          {(['light', 'dark', 'system'] as const).map((value) => (
            <ThemeCard
              key={value}
              theme={value}
              label={t(`settings.theme.${value}`)}
              selected={theme === value}
              onSelect={() => setTheme(value)}
            />
          ))}
        </div>
        <Row
          label={t('settings.pureBlack')}
          description={t('settings.pureBlackBody')}
          htmlFor="setting-black"
        >
          <Switch id="setting-black" checked={black ?? false} onCheckedChange={setBlack} />
        </Row>
      </Group>
      <Group title={t('settings.group.colour')}>
        <Row label={t('settings.accent')} description={t('settings.accentBody')}>
          <div role="radiogroup" aria-label={t('settings.accent')} className="flex gap-2">
            {(Object.keys(accents) as AccentName[]).map((name) => (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={accent === name}
                aria-label={accentNames[name]}
                title={accentNames[name]}
                className={cn(
                  'size-8 rounded-full border-2 border-transparent',
                  accent === name && 'ring-2 ring-brand ring-offset-2 ring-offset-surface',
                )}
                style={{ background: accents[name].light }}
                onClick={() => setAccent(name)}
              />
            ))}
          </div>
        </Row>
      </Group>
      <Group title={t('settings.group.reading')} caption={t('settings.group.readingBody')}>
        <Row label={t('settings.cardTextSize')} htmlFor="setting-size" stacked>
          <div className="flex w-full flex-col gap-3">
            <div className="flex items-center gap-3">
              <span aria-hidden className="font-serif text-[13px] text-ink-3">
                A
              </span>
              <input
                id="setting-size"
                type="range"
                min={-2}
                max={3}
                step={1}
                value={size ?? 0}
                className="flex-1 accent-[var(--accent)]"
                onChange={(event) => setSize(Number(event.target.value))}
              />
              <span aria-hidden className="font-serif text-[20px] text-ink-3">
                A
              </span>
            </div>
            <p className="card-text rounded-lg border border-line px-5 py-4 leading-[1.35] text-ink-1 [--card-size:22px]">
              {t('settings.cardTextSample')}
            </p>
          </div>
        </Row>
        <Row label={t('settings.cardFont')} description={t('settings.cardFontBody')}>
          <Segmented
            label={t('settings.cardFont')}
            value={font}
            onChange={setFont}
            options={[
              { value: 'serif', label: t('settings.font.serif') },
              { value: 'sans', label: t('settings.font.sans') },
            ]}
          />
        </Row>
      </Group>
      <Group title={t('settings.group.interface')}>
        <Row label={t('settings.density')} description={t('settings.densityBody')}>
          <Segmented
            label={t('settings.density')}
            value={density}
            onChange={setDensity}
            options={[
              { value: 'comfortable', label: t('settings.density.comfortable') },
              { value: 'compact', label: t('settings.density.compact') },
            ]}
          />
        </Row>
        <Row
          label={t('settings.reduceMotion')}
          description={t('settings.reduceMotionBody')}
          htmlFor="setting-motion"
        >
          <Switch id="setting-motion" checked={motion ?? false} onCheckedChange={setMotion} />
        </Row>
      </Group>
    </SettingsPage>
  )
}
