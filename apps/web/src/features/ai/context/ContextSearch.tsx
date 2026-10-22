import { FileText, Layers, Play, Rows3, Tag } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { FilterField } from '@/components/forms/FilterField'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { useSettled } from '@/lib/screen/useSettled'
import { useContextOptions, type Pointer } from './useContextOptions'

const icons: Record<Pointer['kind'], ReactNode> = {
  session: <Play />,
  deck: <Layers />,
  topic: <Tag />,
  material: <FileText />,
  cards: <Rows3 />,
}

/** Search the library for an item to attach to the chat. */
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
