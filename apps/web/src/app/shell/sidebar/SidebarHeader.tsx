import { PanelLeft } from 'lucide-react'
import { AppVersion } from '@/shared/ui/page/AppVersion'
import { LogoMark } from '@/shared/ui/page/LogoMark'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

export function SidebarHeader({ expanded }: { expanded: boolean }) {
  const t = useT()
  const run = useRun()
  const toggle = (
    <button
      type="button"
      aria-label={t(expanded ? 'shell.collapseSidebar' : 'shell.expandSidebar')}
      className="group relative flex size-mark shrink-0 cursor-pointer items-center justify-center rounded-nav hover:bg-pane focus-visible:bg-pane"
      onClick={() => run('ui.sidebar.set')}
    >
      <LogoMark
        size="sm"
        className="transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0"
      />
      <PanelLeft className="absolute size-5 text-ink-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 rtl:-scale-x-100" />
    </button>
  )
  if (!expanded) return toggle
  return (
    <div className="flex items-center gap-2.5 ps-2">
      {toggle}
      <div className="flex flex-1 items-end gap-2">
        <div className="font-serif text-lg leading-none font-medium tracking-heading [text-box:trim-both_cap_alphabetic]">
          Keiko
        </div>
        <AppVersion className="leading-none [text-box:trim-both_cap_alphabetic]" />
      </div>
    </div>
  )
}
