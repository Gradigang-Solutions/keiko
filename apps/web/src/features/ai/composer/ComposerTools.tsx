import type { ContextItem } from '@keiko/commands'
import { Tooltip, TooltipContent, TooltipTrigger } from '@keiko/ui-web/components/tooltip'
import { cn } from '@keiko/ui-web/lib/utils'
import { Globe, Paperclip } from 'lucide-react'
import { IconButton } from '@/components/buttons/IconButton'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { ContextPicker } from '../context/ContextPicker'
import { ComposerSheet } from './ComposerSheet'
import { ModelEffort } from './model/ModelEffort'

type Pointer = Exclude<ContextItem, { kind: 'file' }>

/** Attach, context, web search, model and the cold-cache hint: a sheet on phone, a row on wide. */
export function ComposerTools({
  search,
  coldTokens,
  onAttach,
  onPick,
  onSearch,
}: {
  search: boolean
  coldTokens: number | null
  onAttach: () => void
  onPick: (item: Pointer) => void
  onSearch: (on: boolean) => void
}) {
  const t = useT()
  const phone = usePhone()
  if (phone)
    return (
      <>
        <ComposerSheet search={search} onAttach={onAttach} onPick={onPick} onSearch={onSearch} />
        <ModelEffort />
        {search && (
          <IconButton
            label={t('ask.search')}
            title={t('ask.searchHint')}
            shape="round"
            pressed
            onClick={() => onSearch(false)}
          >
            <Globe />
          </IconButton>
        )}
        <div className="ms-auto me-1 flex min-w-0 items-center">
          {coldTokens !== null && <ColdChat tokens={coldTokens} short />}
        </div>
      </>
    )
  return (
    <>
      <IconButton label={t('ask.attach')} size="sm" inkOnHover onClick={onAttach}>
        <Paperclip />
      </IconButton>
      <ContextPicker onPick={onPick} />
      <button
        type="button"
        aria-pressed={search}
        title={t('ask.searchHint')}
        className={cn(
          'flex h-7 items-center gap-1 rounded-md px-1.5 text-ui hover:bg-pane',
          search
            ? 'bg-brand-soft text-brand-text hover:bg-brand-soft'
            : 'text-ink-3 hover:text-ink-1',
        )}
        onClick={() => onSearch(!search)}
      >
        <Globe className="size-3.5" />
        {t('ask.search')}
      </button>
      <div className="ms-auto me-1 flex items-center gap-1.5">
        {coldTokens !== null && <ColdChat tokens={coldTokens} />}
        <ModelEffort />
      </div>
    </>
  )
}

function ColdChat({ tokens, short = false }: { tokens: number; short?: boolean }) {
  const t = useT()
  const format = useFormat()
  const compact = format.compact(tokens)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          aria-label={short ? t('ask.coldTokens', { count: compact }) : undefined}
          className="flex h-6 items-center rounded-full px-2 text-meta whitespace-nowrap text-amber ring-1 ring-amber/60"
        >
          {t(short ? 'ask.coldTokensShort' : 'ask.coldTokens', { count: compact })}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-72 text-ui leading-relaxed">
        {t('ask.coldHint', { count: format.number(tokens) })}
      </TooltipContent>
    </Tooltip>
  )
}
