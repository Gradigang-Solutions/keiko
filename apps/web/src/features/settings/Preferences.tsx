import { settingSpecs } from '@keiko/commands'
import { Switch } from '@keiko/ui-web/components/switch'
import { darkThemeIds, lightThemeIds, type ThemeId } from '@keiko/tokens'
import { Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useChosenThemes } from '@/theme/theme'
import { SettingsPage } from './rows'
import { Choice } from '@/components/settings/Choice'
import { SettingChoice } from '@/components/settings/SettingChoice'
import { SettingNumber } from '@/components/settings/SettingNumber'
import { SettingSegmented } from '@/components/settings/SettingSegmented'
import { SettingSwitch } from '@/components/settings/SettingSwitch'
import { useSetting } from '@/components/settings/useSetting'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { ThemeSelect } from './ThemeSelect'
import { Row } from '@/components/SettingRow'
import { Field, listOf } from '@/components/StudyField'
import { settingDefault } from '@/lib/read'
import { useRun } from '@/lib/errors'

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`)

export function GeneralSettings() {
  const t = useT()
  const [dayStart, setDayStart] = useSetting('general.dayStart')
  return (
    <SettingsPage title={t('settings.general')}>
      <SettingsGroup title={t('settings.group.language')}>
        <Row
          label={t('settings.language')}
          description={t('settings.languageBody')}
          htmlFor="setting-language"
        >
          <SettingChoice id="setting-language" setting="general.language" />
        </Row>
        <Row
          label={t('settings.weekStart')}
          description={t('settings.weekStartBody')}
          htmlFor="setting-week"
        >
          <SettingChoice id="setting-week" setting="general.weekStart" />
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
      </SettingsGroup>
      <SettingsGroup title={t('settings.group.startup')}>
        <Row
          label={t('settings.startScreen')}
          description={t('settings.startScreenBody')}
          htmlFor="setting-start"
        >
          <SettingChoice id="setting-start" setting="general.startScreen" />
        </Row>
        <Row
          label={t('settings.resumeSession')}
          description={t('settings.resumeSessionBody')}
          htmlFor="setting-resume"
        >
          <SettingSwitch id="setting-resume" setting="general.resumeSession" />
        </Row>
      </SettingsGroup>
    </SettingsPage>
  )
}

const retentionSchema = settingSpecs['review.retention'].schema

function RetentionSlider() {
  const t = useT()
  const format = useFormat()
  const [retention, setRetention] = useSetting('review.retention')
  const [shown, setShown] = useState<number | null>(null)
  useEffect(() => setShown(null), [retention])
  const value = shown ?? retention ?? settingDefault('review.retention')
  const commit = () => {
    if (shown !== null && shown !== retention) setRetention(shown)
  }
  return (
    <>
      <input
        id="setting-retention"
        type="range"
        min={retentionSchema.minValue ?? undefined}
        max={retentionSchema.maxValue ?? undefined}
        step={0.01}
        value={value}
        aria-valuetext={format.percent(value)}
        className="w-40 accent-brand"
        onChange={(event) => setShown(Number(event.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span
        aria-label={t('settings.retention')}
        className="w-14 rounded-md border border-line px-2 py-1 text-center font-mono text-ui"
      >
        {format.percent(value)}
      </span>
    </>
  )
}

export function ReviewSettings() {
  const t = useT()
  const [steps, setSteps] = useSetting('review.learningSteps')
  return (
    <SettingsPage title={t('settings.review')}>
      <SettingsGroup
        title={t('settings.group.scheduling')}
        caption={t('settings.group.schedulingBody')}
      >
        <Row label={t('settings.scheduler')} description={t('settings.schedulerBody')}>
          <SettingSegmented setting="review.scheduler" label={t('settings.scheduler')} />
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
              parse={listOf(settingSpecs['review.learningSteps'].schema)}
              onCommit={(value) => setSteps(value as string[])}
              className="h-8 w-28 text-end font-mono text-ui"
            />
          )}
        </Row>
        <Row label={t('settings.maxInterval')} description={t('settings.maxIntervalBody')}>
          <SettingNumber setting="review.maxInterval" suffix={t('settings.days')} />
        </Row>
        <Row
          label={t('settings.buryRelated')}
          description={t('settings.buryRelatedBody')}
          htmlFor="setting-bury"
        >
          <SettingSwitch id="setting-bury" setting="review.buryRelated" />
        </Row>
        <Row label={t('settings.learnAhead')} description={t('settings.learnAheadBody')}>
          <SettingNumber setting="review.learnAhead" suffix={t('settings.minutes')} />
        </Row>
      </SettingsGroup>
      <SettingsGroup
        title={t('settings.group.reviewScreen')}
        caption={t('settings.group.reviewScreenBody')}
      >
        <Row
          label={t('settings.showIntervals')}
          description={t('settings.showIntervalsBody')}
          htmlFor="setting-intervals"
        >
          <SettingSwitch id="setting-intervals" setting="review.showIntervals" />
        </Row>
        <Row
          label={t('settings.autoplayAudio')}
          description={t('settings.autoplayAudioBody')}
          htmlFor="setting-autoplay"
        >
          <SettingSwitch id="setting-autoplay" setting="review.autoplayAudio" />
        </Row>
        <Row label={t('settings.sidePanel')} description={t('settings.sidePanelBody')}>
          <span className="text-ui text-ink-2">{t('settings.overlay')}</span>
          <span className="flex items-center gap-1 text-meta text-ink-4">
            <Lock className="size-3" />
            {t('settings.alwaysOn')}
          </span>
        </Row>
      </SettingsGroup>
    </SettingsPage>
  )
}

function ThemePicker() {
  const t = useT()
  const run = useRun()
  const [theme, setTheme] = useSetting('appearance.theme')
  const [light, setLight] = useSetting('appearance.lightTheme')
  const [dark, setDark] = useSetting('appearance.darkTheme')
  const chosen = useChosenThemes()
  const matching = theme === 'system'
  // The highlighted theme shows whatever the system's mode.
  const preview = (id: ThemeId | null) =>
    id
      ? run('ui.settingPreview.set', { key: 'appearance.theme', value: id })
      : run('ui.settingPreview.clear')
  useEffect(() => () => run('ui.settingPreview.clear'), [run])
  const lightGroup = { label: t('settings.theme.light'), ids: lightThemeIds }
  const darkGroup = { label: t('settings.theme.dark'), ids: darkThemeIds }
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
          onCheckedChange={(on) => chosen && setTheme(on ? 'system' : chosen.theme)}
        />
      </Row>
      {matching ? (
        <>
          <Row label={t('settings.theme.lightTheme')} htmlFor="setting-light-theme">
            <ThemeSelect
              id="setting-light-theme"
              value={light}
              groups={[lightGroup]}
              onChange={setLight}
              onPreview={preview}
            />
          </Row>
          <Row label={t('settings.theme.darkTheme')} htmlFor="setting-dark-theme">
            <ThemeSelect
              id="setting-dark-theme"
              value={dark}
              groups={[darkGroup]}
              onChange={setDark}
              onPreview={preview}
            />
          </Row>
        </>
      ) : (
        <Row label={t('settings.theme.theme')} htmlFor="setting-theme">
          <ThemeSelect
            id="setting-theme"
            value={chosen?.theme}
            groups={[lightGroup, darkGroup]}
            onChange={setTheme}
            onPreview={preview}
          />
        </Row>
      )}
    </>
  )
}

export function AppearanceSettings() {
  const t = useT()
  const [size, setSize] = useSetting('appearance.cardTextSize')
  return (
    <SettingsPage title={t('settings.appearance')}>
      <SettingsGroup title={t('settings.group.theme')}>
        <ThemePicker />
      </SettingsGroup>
      <SettingsGroup title={t('settings.group.reading')} caption={t('settings.group.readingBody')}>
        <Row label={t('settings.cardTextSize')} htmlFor="setting-size" stacked>
          <div className="flex w-full flex-col gap-3">
            <div className="flex items-center gap-3">
              <span aria-hidden className="font-serif text-ui text-ink-3">
                A
              </span>
              <input
                id="setting-size"
                type="range"
                min={-2}
                max={3}
                step={1}
                value={size ?? 0}
                className="flex-1 accent-brand"
                onChange={(event) => setSize(Number(event.target.value))}
              />
              <span aria-hidden className="font-serif text-title text-ink-3">
                A
              </span>
            </div>
            <p className="card-text rounded-lg border border-line px-5 py-4 leading-[1.35] text-ink-1 [--card-size:22px]">
              {t('settings.cardTextSample')}
            </p>
          </div>
        </Row>
        <Row label={t('settings.cardFont')} description={t('settings.cardFontBody')}>
          <SettingSegmented setting="appearance.cardFont" label={t('settings.cardFont')} />
        </Row>
      </SettingsGroup>
      <SettingsGroup title={t('settings.group.interface')}>
        <Row label={t('settings.density')} description={t('settings.densityBody')}>
          <SettingSegmented setting="appearance.density" label={t('settings.density')} />
        </Row>
        <Row
          label={t('settings.reduceMotion')}
          description={t('settings.reduceMotionBody')}
          htmlFor="setting-motion"
        >
          <SettingSwitch id="setting-motion" setting="appearance.reduceMotion" />
        </Row>
      </SettingsGroup>
    </SettingsPage>
  )
}
