import type { SettingsSection } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { pathOf } from '@/shared/lib/screen/pathOf'
import { menuSections } from '../../lib/sections'

export function SettingsMenu({ current }: { current: SettingsSection }) {
  const t = useT()
  const run = useRun()
  return (
    <nav aria-label={t('screen.settings')} className="flex flex-col gap-0.5">
      {menuSections.map(({ section, title }) => (
        <a
          key={section}
          href={pathOf({ screen: 'settings', section })}
          aria-current={section === current ? 'page' : undefined}
          className={cn(
            'flex h-9 items-center rounded-nav px-3 text-body text-ink-2 hover:bg-pane',
            section === current &&
              'bg-surface font-medium text-ink-1 shadow-selected hover:bg-surface',
          )}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
            event.preventDefault()
            run('nav.settings.open', { section })
          }}
        >
          {t(title)}
        </a>
      ))}
    </nav>
  )
}
