import type { SettingsSection } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { Switch } from '@keiko/ui-web/components/switch'
import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { PhoneBar } from '@/components/PhoneBar'
import { Page } from '@/components/page/Page'
import { PageHeader } from '@/components/page/PageHeader'
import { LinkRow } from '@/components/rows/LinkRow'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { pathOf } from '@/lib/routes'
import { AiLogSettings, AiSettings } from './Ai'
import { ImportExportSettings } from './ImportExport'
import { NoteTypeEditor } from './NoteTypeEditor'
import { NoteTypeSettings } from './NoteTypes'
import { AppearanceSettings, GeneralSettings, ReviewSettings } from './Preferences'
import { SettingsMenu, useSetting } from './rows'
import { ShortcutSettings } from './Shortcuts'
import { ConnectedAppsSettings } from './ConnectedApps'
import { SyncAccountSettings } from './SyncAccount'
import { settingDefault } from '@/lib/read'
import { useRun } from '@/lib/errors'

const sections: { section: Exclude<SettingsSection, 'aiLog'>; title: MessageKey }[] = [
  { section: 'general', title: 'settings.general' },
  { section: 'review', title: 'settings.review' },
  { section: 'ai', title: 'settings.ai' },
  { section: 'appearance', title: 'settings.appearance' },
  { section: 'noteTypes', title: 'settings.noteTypes' },
  { section: 'shortcuts', title: 'settings.shortcuts' },
  { section: 'sync', title: 'settings.sync' },
  { section: 'connectedApps', title: 'settings.connectedApps' },
  { section: 'data', title: 'settings.data' },
]

const pages: Record<SettingsSection, () => ReactNode> = {
  general: () => <GeneralSettings />,
  review: () => <ReviewSettings />,
  ai: () => <AiSettings />,
  aiLog: () => <AiLogSettings />,
  appearance: () => <AppearanceSettings />,
  noteTypes: () => <NoteTypeSettings />,
  shortcuts: () => <ShortcutSettings />,
  sync: () => <SyncAccountSettings />,
  connectedApps: () => <ConnectedAppsSettings />,
  data: () => <ImportExportSettings />,
}

const open = (run: ReturnType<typeof useRun>, section?: SettingsSection) =>
  run('nav.settings.open', section ? { section } : undefined)

export function Settings({
  section,
  noteTypeId,
}: {
  section: SettingsSection | null
  noteTypeId?: string
}) {
  const t = useT()
  const phone = usePhone()
  const run = useRun()
  const noteType = noteTypeId ? <NoteTypeEditor key={noteTypeId} noteTypeId={noteTypeId} /> : null
  if (phone) {
    if (noteType) return noteType
    if (!section) return <PhoneIndex />
    const title =
      section === 'aiLog' ? 'settings.aiLog' : sections.find((s) => s.section === section)!.title
    const back =
      section === 'aiLog'
        ? { label: t('settings.ai'), onBack: () => open(run, 'ai') }
        : { label: t('screen.settings'), onBack: () => open(run) }
    return (
      <Page layout="phone" gap="tight" top="bar">
        <PhoneBar back={back} />
        <PageHeader title={t(title)} />
        {pages[section]()}
      </Page>
    )
  }
  const current = noteType ? 'noteTypes' : (section ?? 'general')
  const fullWidth = current === 'aiLog' || noteType !== null
  const menu = fullWidth ? null : (
    <nav aria-label={t('screen.settings')} className="flex flex-col gap-0.5">
      {sections.map(({ section: s, title }) => (
        <a
          key={s}
          href={pathOf({ screen: 'settings', section: s })}
          aria-current={s === current ? 'page' : undefined}
          className={cn(
            'flex h-9 items-center rounded-nav px-3 text-body text-ink-2 hover:bg-pane',
            s === current &&
              'bg-surface font-medium text-ink-1 shadow-[0_0_0_1px_var(--line)] hover:bg-surface',
          )}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
            event.preventDefault()
            open(run, s)
          }}
        >
          {t(title)}
        </a>
      ))}
    </nav>
  )
  return (
    <Page layout="wide" className={cn(fullWidth && 'max-w-none')}>
      <SettingsMenu.Provider value={menu}>{noteType ?? pages[current]()}</SettingsMenu.Provider>
    </Page>
  )
}

function PhoneIndex() {
  const t = useT()
  const format = useFormat()
  const [scheduler] = useSetting('review.scheduler')
  const [retention] = useSetting('review.retention')
  const [steps] = useSetting('review.learningSteps')
  const [bury, setBury] = useSetting('review.buryRelated')
  const [intervals, setIntervals] = useSetting('review.showIntervals')
  const [autoplay, setAutoplay] = useSetting('review.autoplayAudio')
  return (
    <Page layout="phone" top="bar">
      <PageHeader title={t('screen.settings')} />
      <SettingsGroup title={t('settings.group.scheduling')}>
        <LinkRow
          label={t('settings.scheduler')}
          value={scheduler === 'sm2' ? 'SM-2' : 'FSRS'}
          command={['nav.settings.open', { section: 'review' }]}
        />
        <LinkRow
          label={t('settings.retention')}
          value={retention === undefined ? '' : format.percent(retention)}
          command={['nav.settings.open', { section: 'review' }]}
        />
        <LinkRow
          label={t('settings.learningSteps')}
          value={steps?.join(' ') ?? ''}
          command={['nav.settings.open', { section: 'review' }]}
        />
        <label className="flex items-center gap-3 px-4 py-3">
          <span className="flex-1 text-lead">{t('settings.buryRelated')}</span>
          <Switch
            checked={bury ?? settingDefault('review.buryRelated')}
            onCheckedChange={setBury}
          />
        </label>
      </SettingsGroup>
      <SettingsGroup title={t('settings.group.reviewScreen')}>
        <label className="flex items-center gap-3 px-4 py-3">
          <span className="flex-1 text-lead">{t('settings.showIntervals')}</span>
          <Switch
            checked={intervals ?? settingDefault('review.showIntervals')}
            onCheckedChange={setIntervals}
          />
        </label>
        <label className="flex items-center gap-3 px-4 py-3">
          <span className="flex-1 text-lead">{t('settings.autoplayAudio')}</span>
          <Switch
            checked={autoplay ?? settingDefault('review.autoplayAudio')}
            onCheckedChange={setAutoplay}
          />
        </label>
      </SettingsGroup>
      <SettingsGroup title={t('settings.group.app')}>
        {sections
          .filter(({ section }) => section !== 'review' && section !== 'shortcuts')
          .map(({ section, title }) => (
            <LinkRow key={section} label={t(title)} command={['nav.settings.open', { section }]} />
          ))}
      </SettingsGroup>
    </Page>
  )
}
