import type { ContextItem } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { FileText, Image, Layers, Play, Rows3, Tag, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { useT } from '@/shared/hooks/i18n/useT'

const icons: Record<ContextItem['kind'], ReactNode> = {
  cards: <Rows3 />,
  deck: <Layers />,
  topic: <Tag />,
  material: <FileText />,
  session: <Play />,
  file: <FileText />,
}

export function ContextChip({ item, onRemove }: { item: ContextItem; onRemove?: () => void }) {
  const t = useT()
  const label = item.kind === 'file' ? item.name : item.label
  const icon =
    item.kind === 'file' && item.mediaType !== 'application/pdf' ? <Image /> : icons[item.kind]
  return (
    <span
      className={cn(
        'flex h-7 max-w-64 items-center gap-1.5 rounded-md bg-brand-soft ps-2 text-ui text-ink-1 [&_svg]:size-3.5 [&_svg]:shrink-0',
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
        <IconButton label={t('ask.removeContext')} size="sm" inkOnHover onClick={onRemove}>
          <X />
        </IconButton>
      )}
    </span>
  )
}
