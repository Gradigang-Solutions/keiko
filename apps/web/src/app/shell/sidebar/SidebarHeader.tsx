import { cn } from '@keiko/ui-web/lib/utils'
import { AppVersion } from '@/shared/ui/page/AppVersion'
import { LogoMark } from '@/shared/ui/page/LogoMark'
import { RailTip } from '@/shared/ui/nav/RailTip'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

export function SidebarHeader({ expanded }: { expanded: boolean }) {
  const t = useT()
  const run = useRun()
  const label = t(expanded ? 'shell.collapseSidebar' : 'shell.expandSidebar')
  return (
    <div className={cn('flex items-center gap-2.5', expanded && 'ps-2')}>
      <RailTip rail label={label}>
        <button
          type="button"
          aria-label={label}
          className="group flex size-mark shrink-0 cursor-pointer rounded-nav"
          onClick={() => run('ui.sidebar.set')}
        >
          <LogoMark size="sm" hover={expanded ? 'gather' : 'spread'} />
        </button>
      </RailTip>
      {expanded && (
        <div className="flex flex-1 items-end gap-2">
          <div className="font-serif text-lg leading-none font-medium tracking-heading [text-box:trim-both_cap_alphabetic]">
            Keiko
          </div>
          <AppVersion className="leading-none [text-box:trim-both_cap_alphabetic]" />
        </div>
      )}
    </div>
  )
}
