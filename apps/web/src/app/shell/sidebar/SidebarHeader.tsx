import { PanelLeft } from 'lucide-react'
import { LogoMark } from '@/components/page/LogoMark'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'

/** The logo, which toggles the sidebar, and the wordmark when expanded. */
export function SidebarHeader({ expanded }: { expanded: boolean }) {
  const t = useT()
  const run = useRun()
  const toggle = (
    <button
      type="button"
      aria-label={t(expanded ? 'shell.collapseSidebar' : 'shell.expandSidebar')}
      className="group relative flex size-[26px] shrink-0 cursor-pointer items-center justify-center rounded-nav hover:bg-pane focus-visible:bg-pane"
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
      <div className="flex-1 font-serif text-lg leading-none font-medium tracking-heading [text-box:trim-both_cap_alphabetic]">
        Keiko
      </div>
    </div>
  )
}
