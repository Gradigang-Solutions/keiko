import { FileText, Layers, Play, Rows3, Tag } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { FilterField } from '@/shared/ui/forms/FilterField'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { useSettled } from '@/shared/hooks/useSettled'
import { useContextOptions, type Pointer } from '../hooks/useContextOptions'

const icons: Record<Pointer['kind'], ReactNode> = {
  session: <Play />,
  deck: <Layers />,
  topic: <Tag />,
  material: <FileText />,
  cards: <Rows3 />,
}

export function ContextSearch({ onPick }: { onPick: (item: Pointer) => void }) {
  const t = useT()
  const phone = usePhone()
  const [text, setText] = useState('')
  const [settled] = useSettled(text.trim())
  const options = useContextOptions(settled)
  const pick = (item: Pointer) => {
    onPick(item)
    setText('')
  }
  return (
    <>
      <FilterField
        autoFocus
        size={phone ? 'md' : 'sm'}
        value={text}
        label={t('ask.contextSearch')}
        placeholder={t('ask.contextSearch')}
        onChange={setText}
        className="mb-1"
      />
      <div className="flex max-h-72 flex-col overflow-y-auto max-sm:max-h-[50dvh]">
        {options?.map((option) => (
          <button
            key={`${option.kind}:${option.key}`}
            type="button"
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-ui text-ink-2 hover:bg-pane [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-ink-4"
            onClick={() => pick(option.item)}
          >
            {icons[option.kind]}
            <span dir="auto" className="min-w-0 truncate">
              {option.kind === 'topic' ? (
                <span className="font-mono text-ui">{option.label}</span>
              ) : (
                option.label
              )}
            </span>
          </button>
        ))}
        {settled && options?.length === 0 && (
          <EmptyNote align="start" className="px-2.5">
            {t('ask.contextNone')}
          </EmptyNote>
        )}
      </div>
    </>
  )
}
