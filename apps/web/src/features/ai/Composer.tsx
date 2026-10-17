import { attachmentTypes, type ContextItem } from '@keiko/commands'
import { toast } from '@keiko/ui-web/components/sonner'
import { cn } from 'cn'
import {
  ArrowUp,
  FileText,
  Globe,
  Image,
  Layers,
  Paperclip,
  Play,
  Rows3,
  Square,
  Tag,
  X,
} from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { ContextPicker } from './ContextPicker'

const icons: Record<ContextItem['kind'], ReactNode> = {
  cards: <Rows3 />,
  deck: <Layers />,
  topic: <Tag />,
  material: <FileText />,
  session: <Play />,
  file: <FileText />,
}

function Chip({ item, onRemove }: { item: ContextItem; onRemove: () => void }) {
  const t = useT()
  const label = item.kind === 'file' ? item.name : item.label
  const icon =
    item.kind === 'file' && item.mediaType !== 'application/pdf' ? <Image /> : icons[item.kind]
  return (
    <span className="flex h-7 max-w-64 items-center gap-1.5 rounded-md bg-brand-soft ps-2 pe-1 text-[12.5px] text-ink-1 [&_svg]:size-3.5 [&_svg]:shrink-0">
      {icon}
      <span dir="auto" className={cn('truncate', item.kind === 'topic' && 'font-mono')}>
        {item.kind === 'cards' && item.ids.length > 1
          ? t('ask.contextCards', { count: item.ids.length })
          : label}
      </span>
      <button
        type="button"
        aria-label={t('ask.removeContext')}
        className="flex size-5 items-center justify-center rounded text-ink-4 hover:text-ink-1"
        onClick={onRemove}
      >
        <X />
      </button>
    </span>
  )
}

/**
 * The composer (09 §7): the chat's context chips, the message, 📎 to attach a PDF or a picture,
 * + Context, the Search toggle, and Send, which is Stop while an answer is written.
 */
export function Composer({
  chatId,
  context,
  search,
  running,
  draft,
  onDraft,
  onSend,
  onStop,
  ensureChat,
}: {
  chatId: string
  context: readonly ContextItem[]
  search: boolean
  running: boolean
  draft: string
  onDraft: (text: string) => void
  onSend: (text: string) => void
  onStop: () => void
  /** Starts the chat (a new one exists only once something is added to it). */
  ensureChat: () => Promise<void>
}) {
  const t = useT()
  const device = useDevice()
  const { bus } = device
  const phone = usePhone()
  const fileInput = useRef<HTMLInputElement>(null)
  const [attaching, setAttaching] = useState(0)
  const fail = (error: unknown) => reportFailure(t, error)

  const add = (items: ContextItem[]) =>
    void bus.execute('ai.context.add', { chatId, items }).catch(fail)

  async function attach(files: readonly File[]) {
    for (const file of files) {
      if (!(attachmentTypes as readonly string[]).includes(file.type)) {
        toast.error(t('ask.fileType'))
        continue
      }
      setAttaching((count) => count + 1)
      try {
        const hash = await device.files.put(file)
        await bus.execute('ai.context.add', {
          chatId,
          items: [
            {
              kind: 'file',
              hash,
              name: file.name.slice(0, 200) || 'file',
              mediaType: file.type as (typeof attachmentTypes)[number],
            },
          ],
        })
      } catch (error) {
        fail(error)
      } finally {
        setAttaching((count) => count - 1)
      }
    }
  }

  const send = () => {
    const text = draft.trim()
    if (!text || running || attaching > 0) return
    onSend(text)
  }

  return (
    <div className="rounded-xl border border-line bg-surface shadow-[0_1px_2px_rgba(20,20,30,0.04)] focus-within:border-ink-4/50">
      {context.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-3 pt-3">
          {context.map((item, i) => (
            <Chip
              key={i}
              item={item}
              onRemove={() => void bus.execute('ai.context.remove', { chatId, item }).catch(fail)}
            />
          ))}
        </div>
      )}
      <textarea
        dir="auto"
        rows={phone ? 1 : 2}
        value={draft}
        placeholder={t('ask.placeholder')}
        aria-label={t('ask.placeholder')}
        className="field-sizing-content max-h-60 min-h-11 w-full resize-none bg-transparent px-3.5 py-3 text-[14.5px] text-ink-1 outline-none placeholder:text-ink-4"
        onChange={(event) => onDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            send()
          } else if (event.key === 'Escape' && running) {
            event.preventDefault()
            onStop()
          }
        }}
      />
      <div className="flex items-center gap-1 px-2 pb-2">
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={attachmentTypes.join(',')}
          onChange={(event) => {
            // Taken now: clearing the input (to pick the same file again) empties its list.
            const picked = [...(event.target.files ?? [])]
            event.target.value = ''
            void ensureChat().then(() => attach(picked))
          }}
        />
        <button
          type="button"
          aria-label={t('ask.attach')}
          title={t('ask.attach')}
          className="flex size-7 items-center justify-center rounded-md text-ink-3 hover:bg-pane hover:text-ink-1"
          onClick={() => fileInput.current?.click()}
        >
          <Paperclip className="size-4" />
        </button>
        <ContextPicker onPick={(item) => void ensureChat().then(() => add([item]))} />
        <button
          type="button"
          aria-pressed={search}
          title={t('ask.searchHint')}
          className={cn(
            'flex h-7 items-center gap-1 rounded-md px-1.5 text-[13px] hover:bg-pane',
            search
              ? 'bg-brand-soft text-brand-text hover:bg-brand-soft'
              : 'text-ink-3 hover:text-ink-1',
          )}
          onClick={() =>
            void ensureChat()
              .then(() => bus.execute('ai.chat.search.set', { chatId, on: !search }))
              .catch(fail)
          }
        >
          <Globe className="size-3.5" />
          {t('ask.search')}
        </button>
        <span className="ms-auto me-2 text-[12px] text-ink-4 max-sm:hidden">
          {t('ask.previewed')}
        </span>
        {running ? (
          <button
            type="button"
            aria-label={t('ask.stop')}
            title={t('ask.stop')}
            className="flex size-7 items-center justify-center rounded-md bg-ink-1 text-paper"
            onClick={onStop}
          >
            <Square className="size-3 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            aria-label={t('ask.send')}
            title={t('ask.send')}
            disabled={!draft.trim() || attaching > 0}
            className="flex size-7 items-center justify-center rounded-md bg-ink-1 text-paper disabled:opacity-30"
            onClick={send}
          >
            <ArrowUp className="size-4" />
          </button>
        )}
      </div>
    </div>
  )
}
