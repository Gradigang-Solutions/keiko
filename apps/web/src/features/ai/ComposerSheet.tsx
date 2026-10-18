import type { ContextItem } from '@keiko/commands'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Switch } from '@keiko/ui-web/components/switch'
import { ChevronLeft, ChevronRight, Globe, Paperclip, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useT } from '@/lib/language'
import { ContextSearch } from './ContextPicker'

type Pointer = Exclude<ContextItem, { kind: 'file' }>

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
        <span className="truncate text-[15px] text-ink-1">{title}</span>
        {hint && <span className="truncate text-[13px] text-ink-4">{hint}</span>}
      </span>
      {end}
    </button>
  )
}

/**
 * The composer's + on a phone (09 §9), as AI chat apps have it: attach, + Context and the Search
 * toggle in a bottom sheet, so the composer's row keeps to +, the model, the cache warning and
 * Send. Context opens in the sheet itself, with Back.
 */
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
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setView('menu')
      }}
    >
      <button
        type="button"
        aria-label={t('ask.addTo')}
        className="flex size-8 items-center justify-center rounded-full border border-line text-ink-2 active:bg-pane"
        onClick={() => setOpen(true)}
      >
        <Plus className="size-4" />
      </button>
      <DialogContent
        showCloseButton={false}
        className="inset-x-0 top-auto bottom-0 flex max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none rounded-t-2xl p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto mt-1 mb-2 h-1 w-9 shrink-0 rounded-full bg-line" />
        {view === 'menu' ? (
          <DialogTitle className="sr-only">{t('ask.addTo')}</DialogTitle>
        ) : (
          <div className="flex items-center gap-1 pb-1">
            <button
              type="button"
              aria-label={t('ask.back')}
              className="flex size-9 items-center justify-center rounded-full text-ink-2 active:bg-pane"
              onClick={() => setView('menu')}
            >
              <ChevronLeft className="size-5 rtl:-scale-x-100" />
            </button>
            <DialogTitle className="text-[15px] font-semibold">{t('ask.context')}</DialogTitle>
          </div>
        )}
        <DialogDescription className="sr-only">{t('ask.addToHint')}</DialogDescription>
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
                end={<ChevronRight className="size-4 text-ink-4 rtl:-scale-x-100" />}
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
      </DialogContent>
    </Dialog>
  )
}
