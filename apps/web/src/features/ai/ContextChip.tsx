import type { ContextItem } from '@keiko/commands'
import { cn } from 'cn'
import { FileText, Image, Layers, Play, Rows3, Tag, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '@/lib/language'

const icons: Record<ContextItem['kind'], ReactNode> = {
  cards: <Rows3 />,
  deck: <Layers />,
  topic: <Tag />,
  material: <FileText />,
  session: <Play />,
  file: <FileText />,
}

/**
 * What a chat points the AI at, as a chip: in the composer (removable) until the message goes,
 * then above that message, as its attachments are.
 */
export function ContextChip({ item, onRemove }: { item: ContextItem; onRemove?: () => void }) {
  const t = useT()
  const label = item.kind === 'file' ? item.name : item.label
  const icon =
    item.kind === 'file' && item.mediaType !== 'application/pdf' ? <Image /> : icons[item.kind]
  return (
    <span
      className={cn(
        'flex h-7 max-w-64 items-center gap-1.5 rounded-md bg-brand-soft ps-2 text-[12.5px] text-ink-1 [&_svg]:size-3.5 [&_svg]:shrink-0',
        onRemove ? 'pe-1' : 'pe-2',
      )}
    >
      {icon}
      <span dir="auto" className={cn('truncate', item.kind === 'topic' && 'font-mono')}>
        {item.kind === 'cards' && item.ids.length > 1
          ? t('ask.contextCards', { count: item.ids.length })
          : label}
      </span>
      {onRemove && (
        <button
          type="button"
          aria-label={t('ask.removeContext')}
          className="flex size-5 items-center justify-center rounded text-ink-4 hover:text-ink-1"
          onClick={onRemove}
        >
          <X />
        </button>
      )}
    </span>
  )
}
