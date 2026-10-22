import type { ContextItem } from '@keiko/commands'
import { Drawer, DrawerContent, DrawerDescription } from '@keiko/ui-web/components/drawer'
import { Switch } from '@keiko/ui-web/components/switch'
import { Globe, Paperclip, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { IconButton } from '@/components/buttons/IconButton'
import { ChevronForward } from '@/components/rows/ChevronForward'
import { useT } from '@/lib/i18n/useT'
import { ContextSearch } from '../context/ContextSearch'
import { DrawerHeader } from './DrawerHeader'

type Pointer = Exclude<ContextItem, { kind: 'file' }>

/** The phone's tools: attach, add context, search the web. */
export function ComposerSheet({
  search,
  onAttach,
  onPick,
  onSearch,
}: {
  search: boolean
  onAttach: () => void
  onPick: (item: Pointer) => void
  onSearch: (on: boolean) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<'menu' | 'context'>('menu')
  const close = () => setOpen(false)
  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setView('menu')
      }}
    >
      <IconButton label={t('ask.addTo')} shape="round" tone="normal" onClick={() => setOpen(true)}>
        <Plus />
      </IconButton>
      <DrawerContent className="px-2">
        <DrawerHeader
          title={t(view === 'menu' ? 'ask.addTo' : 'ask.context')}
          {...(view === 'menu' ? {} : { onBack: () => setView('menu') })}
        />
        <DrawerDescription className="sr-only">{t('ask.addToHint')}</DrawerDescription>
        <div className="min-h-0 overflow-y-auto">
          {view === 'menu' && (
            <>
              <Row
                icon={<Paperclip />}
                title={t('ask.attach')}
                onPick={() => {
                  close()
                  onAttach()
                }}
              />
              <Row
                icon={<Plus />}
                title={t('ask.context')}
                hint={t('ask.contextHint')}
                end={<ChevronForward />}
                onPick={() => setView('context')}
              />
              <Row
                icon={<Globe />}
                title={t('ask.search')}
                hint={t('ask.searchHint')}
                end={
                  <Switch
                    checked={search}
                    tabIndex={-1}
                    aria-hidden
                    className="pointer-events-none"
                  />
                }
                onPick={() => onSearch(!search)}
              />
            </>
          )}
          {view === 'context' && (
            <div className="px-1 pb-1">
              <ContextSearch
                onPick={(item) => {
                  onPick(item)
                  close()
                }}
              />
            </div>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  )
}

function Row({
  icon,
  title,
  hint,
  end,
  onPick,
}: {
  icon: ReactNode
  title: string
  hint?: string
  end?: ReactNode
  onPick: () => void
}) {
  return (
    <button
      type="button"
      className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start active:bg-pane [&>svg]:size-5 [&>svg]:shrink-0 [&>svg]:text-ink-3"
      onClick={onPick}
    >
      {icon}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-lead text-ink-1">{title}</span>
        {hint && <span className="truncate text-ui text-ink-4">{hint}</span>}
      </span>
      {end}
    </button>
  )
}
