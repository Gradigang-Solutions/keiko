import { interfaceLanguages } from '@keiko/core'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { Switch } from '@keiko/ui-web/components/switch'
import { darkThemeIds, lightThemeIds, themes, type ThemeId } from '@keiko/tokens'
import { cn } from 'cn'
import { Check, Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { useFormat } from '@/lib/format'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { useChosenThemes } from '@/theme/theme'
import { Group, SettingsPage, useSetting } from './rows'
import { Row, Segmented } from '@/components/SettingRow'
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

/**
 * A theme's choice, drawn in the theme itself: its name in its ink on its paper, with its accent,
 * its body text and its status colours as dots. Pointing at it previews it on the whole app.
 */
function ThemeTile({
  id,
  selected,
  onSelect,
  onPreview,
}: {
  id: ThemeId
  selected: boolean
  onSelect: () => void
  onPreview: (id: ThemeId | null) => void
}) {
  const { name, colors } = themes[id]
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      className={cn(
        'flex h-11 min-w-0 items-center gap-2.5 rounded-lg border px-3 text-start text-[13px]',
        selected && 'ring-2 ring-brand ring-offset-2 ring-offset-surface',
      )}
      style={{ background: colors.paper, borderColor: colors.line, color: colors.ink1 }}
      onClick={onSelect}
      onPointerEnter={(event) => event.pointerType === 'mouse' && onPreview(id)}
      onPointerLeave={() => onPreview(null)}
    >
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <span aria-hidden className="flex shrink-0 gap-1">
        {[colors.accent, colors.ink3, colors.green, colors.red].map((color, i) => (
          <span key={i} className="size-2.5 rounded-full" style={{ background: color }} />
        ))}
      </span>
      {selected && <Check aria-hidden className="size-3.5 shrink-0" />}
    </button>
  )
}

/**
 * Every theme, the light ones then the dark ones. Matching the system, a light and a dark one
 * are chosen (Light theme, Dark theme); otherwise the one theme.
 */
function ThemePicker() {
  const t = useT()
  const { bus } = useDevice()
  const [theme, setTheme] = useSetting('appearance.theme')
  const [light, setLight] = useSetting('appearance.lightTheme')
  const [dark, setDark] = useSetting('appearance.darkTheme')
  const chosen = useChosenThemes()
  const matching = theme === 'system'
  const preview = (id: ThemeId | null) => {
    const run = id
      ? bus.execute('ui.settingPreview.set', {
          key: matching ? `appearance.${themes[id].mode}Theme` : 'appearance.theme',
          value: id,
        })
      : bus.execute('ui.settingPreview.clear')
    void run.catch(console.error)
  }
  // The preview goes with the page.
  useEffect(() => () => void bus.execute('ui.settingPreview.clear').catch(console.error), [bus])
  const select = (id: ThemeId) => {
    preview(null)
    if (!matching) setTheme(id)
    else if (themes[id].mode === 'light') setLight(id)
    else setDark(id)
  }
  return (
    <>
      <Row
        label={t('settings.theme.system')}
        description={t('settings.theme.systemBody')}
        htmlFor="setting-match-system"
      >
        <Switch
          id="setting-match-system"
          checked={matching}
          disabled={chosen === undefined}
          // Turned off, the theme in use stays.
          onCheckedChange={(on) => chosen && setTheme(on ? 'system' : chosen.theme)}
        />
      </Row>
      {(['light', 'dark'] as const).map((mode) => (
        <div key={mode} className="flex flex-col gap-2 p-3">
          <span className="px-1 text-[12px] font-medium text-ink-4">
            {t(`settings.theme.${mode}`)}
          </span>
          <div
            role="radiogroup"
            aria-label={t(`settings.theme.${mode}`)}
            className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2"
          >
            {(mode === 'light' ? lightThemeIds : darkThemeIds).map((id) => (
              <ThemeTile
                key={id}
                id={id}
                selected={matching ? id === (mode === 'light' ? light : dark) : id === theme}
                onSelect={() => select(id)}
                onPreview={preview}
              />
            ))}
          </div>
        </div>
      ))}
    </>
  )
}

/** Appearance (08e): the theme, the card's text, the interface. */
export function AppearanceSettings() {
  const t = useT()
  const [size, setSize] = useSetting('appearance.cardTextSize')
  const [font, setFont] = useSetting('appearance.cardFont')
  const [density, setDensity] = useSetting('appearance.density')
  const [motion, setMotion] = useSetting('appearance.reduceMotion')
  return (
    <SettingsPage title={t('settings.appearance')}>
      <Group title={t('settings.group.theme')}>
        <ThemePicker />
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
