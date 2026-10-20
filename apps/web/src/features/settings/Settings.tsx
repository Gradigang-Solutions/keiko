import type { SettingsSection } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { Switch } from '@keiko/ui-web/components/switch'
import { cn } from 'cn'
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { PhoneBar } from '@/components/PhoneBar'
import { SidePanel } from '@/components/SidePanel'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { pathOf } from '@/lib/routes'
import { saveView, useView } from '@/lib/views'
import { AiLogSettings, AiSettings } from './Ai'
import { ImportExportSettings } from './ImportExport'
import { NoteTypeEditor } from './NoteTypeEditor'
import { NoteTypeSettings } from './NoteTypes'
import { HistorySettings } from './History'
import { AppearanceSettings, GeneralSettings, ReviewSettings } from './Preferences'
import { useSetting } from './rows'
import { ShortcutSettings } from './Shortcuts'
import { ConnectedAppsSettings } from './ConnectedApps'
import { SyncAccountSettings } from './SyncAccount'

/** The sections, in the order the list shows them; the request log is a page of AI assistant. */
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
  { section: 'history', title: 'settings.history' },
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
  history: () => <HistorySettings />,
}

const open = (bus: ReturnType<typeof useDevice>['bus'], section?: SettingsSection) =>
  void bus.execute('nav.settings.open', section ? { section } : undefined).catch(console.error)

/**
 * Settings (08): a section list beside the section's page, or beside a note type's (under Note
 * types); on a phone (M11), the index of sections with the review settings inline, then each
 * section, or note type, on a page of its own.
 */
export function Settings({
  section,
  noteTypeId,
}: {
  section: SettingsSection | null
  noteTypeId?: string
}) {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
  const menu = useView('settings.menu')
  useUiAction('sidePanel.set', ({ open: wanted }) => saveView('settings.menu', wanted ?? !menu))
  const menuWidth = useView('settings.menuWidth')
  useUiAction('sidePanel.resize', ({ width }) => saveView('settings.menuWidth', width))
  const noteType = noteTypeId ? <NoteTypeEditor key={noteTypeId} noteTypeId={noteTypeId} /> : null
  if (phone) {
    if (noteType) return noteType
    if (!section) return <PhoneIndex />
    const title =
      section === 'aiLog' ? 'settings.aiLog' : sections.find((s) => s.section === section)!.title
    // The AI log is a page of AI's: back there, not to the index.
    const back =
      section === 'aiLog'
        ? { label: t('settings.ai'), onBack: () => open(bus, 'ai') }
        : { label: t('screen.settings'), onBack: () => open(bus) }
    return (
      <div className="flex flex-col gap-4 px-4 pt-1 pb-4">
        <PhoneBar back={back} />
        <h1 className="font-serif text-[30px] leading-tight">{t(title)}</h1>
        {pages[section]()}
      </div>
    )
  }
  const current = noteType ? 'noteTypes' : (section ?? 'general')
  return (
    <div className="flex min-h-full shrink-0">
      <SidePanel
        open={menu}
        width={menuWidth}
        title={t('screen.settings')}
        toggleLabel={t('settings.showMenu')}
        resizeLabel={t('settings.resizeMenu')}
        className="sticky top-0 h-dvh self-start"
      >
        <nav aria-label={t('screen.settings')} className="flex flex-col gap-0.5">
          {sections.map(({ section: s, title }) => (
            <a
              key={s}
              href={pathOf({ screen: 'settings', section: s })}
              aria-current={
                s === current || (s === 'ai' && current === 'aiLog') ? 'page' : undefined
              }
              className={cn(
                'flex h-9 items-center rounded-nav px-3 text-[13.5px] text-ink-2 hover:bg-pane',
                (s === current || (s === 'ai' && current === 'aiLog')) &&
                  'bg-surface font-medium text-ink-1 shadow-[0_0_0_1px_var(--line)] hover:bg-surface',
              )}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
                event.preventDefault()
                open(bus, s)
              }}
            >
              {t(title)}
            </a>
          ))}
        </nav>
      </SidePanel>
      <div
        className={cn(
          'mx-auto w-full min-w-0 px-7 pt-7 pb-7',
          // The AI log's table and a note type's page take the screen's width.
          current !== 'aiLog' && !noteType && 'max-w-content',
          // Room under the list's toggle, floating at the top-start corner.
          !menu && 'pt-16',
        )}
      >
        {noteType ?? pages[current]()}
      </div>
    </div>
  )
}

/** A row of the phone's index: a label, its value, a chevron. */
function IndexRow({
  label,
  value,
  onClick,
}: {
  label: string
  value?: ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="flex w-full items-center gap-3 border-b border-line-soft px-4 py-3 text-start last:border-b-0"
      onClick={onClick}
    >
      <span className="flex-1 text-[15px]">{label}</span>
      {value !== undefined && <span className="text-[14px] text-ink-3">{value}</span>}
      <ChevronRight className="size-4 text-ink-4 rtl:-scale-x-100" />
    </button>
  )
}

/** M11: scheduling and review inline, then the other sections. */
function PhoneIndex() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const [scheduler] = useSetting('review.scheduler')
  const [retention] = useSetting('review.retention')
  const [steps] = useSetting('review.learningSteps')
  const [bury, setBury] = useSetting('review.buryRelated')
  const [intervals, setIntervals] = useSetting('review.showIntervals')
  const [autoplay, setAutoplay] = useSetting('review.autoplayAudio')
  const card = 'overflow-hidden rounded-xl border border-line bg-surface'
  const heading = 'px-1 text-[12px] font-medium tracking-[0.04em] text-ink-4 uppercase'
  return (
    <div className="flex flex-col gap-5 px-4 pt-1 pb-4">
      <h1 className="font-serif text-[32px] leading-tight">{t('screen.settings')}</h1>
      <section className="flex flex-col gap-2">
        <h2 className={heading}>{t('settings.group.scheduling')}</h2>
        <div className={card}>
          <IndexRow
            label={t('settings.scheduler')}
            value={scheduler === 'sm2' ? 'SM-2' : 'FSRS'}
            onClick={() => open(bus, 'review')}
          />
          <IndexRow
            label={t('settings.retention')}
            value={retention === undefined ? '' : format.percent(retention)}
            onClick={() => open(bus, 'review')}
          />
          <IndexRow
            label={t('settings.learningSteps')}
            value={steps?.join(' ') ?? ''}
            onClick={() => open(bus, 'review')}
          />
          <label className="flex items-center gap-3 px-4 py-3">
            <span className="flex-1 text-[15px]">{t('settings.buryRelated')}</span>
            <Switch checked={bury ?? false} onCheckedChange={setBury} />
          </label>
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className={heading}>{t('settings.group.reviewScreen')}</h2>
        <div className={card}>
          <label className="flex items-center gap-3 px-4 py-3">
            <span className="flex-1 text-[15px]">{t('settings.showIntervals')}</span>
            <Switch checked={intervals ?? false} onCheckedChange={setIntervals} />
          </label>
          <label className="flex items-center gap-3 px-4 py-3">
            <span className="flex-1 text-[15px]">{t('settings.autoplayAudio')}</span>
            <Switch checked={autoplay ?? true} onCheckedChange={setAutoplay} />
          </label>
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className={heading}>{t('settings.group.app')}</h2>
        <div className={card}>
          {sections
            .filter(({ section }) => section !== 'review' && section !== 'shortcuts')
            .map(({ section, title }) => (
              <IndexRow key={section} label={t(title)} onClick={() => open(bus, section)} />
            ))}
        </div>
      </section>
    </div>
  )
}
