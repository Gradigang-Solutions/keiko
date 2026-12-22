import { useState } from 'react'
import { AppVersion } from '@/shared/ui/page/AppVersion'
import { LogoMark } from '@/shared/ui/page/LogoMark'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

export function SidebarHeader({ expanded, rail }: { expanded: boolean; rail: boolean }) {
  const t = useT()
  const run = useRun()
  const [held, setHeld] = useState<boolean | null>(null)
  const hold = () => setHeld(expanded)
  const release = () => setHeld(null)
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex w-9 shrink-0 justify-center">
        <button
          type="button"
          aria-label={t(expanded ? 'shell.collapseSidebar' : 'shell.expandSidebar')}
          className="group flex size-mark shrink-0 cursor-pointer rounded-nav"
          onPointerEnter={hold}
          onPointerLeave={release}
          onFocus={hold}
          onBlur={release}
          onClick={() => run('ui.sidebar.set')}
        >
          <LogoMark size="sm" motion={(held ?? expanded) ? 'gather' : 'spread'} />
        </button>
      </div>
      {!rail && (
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
