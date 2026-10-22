import { attachmentTypes, type ContextItem } from '@keiko/commands'
import { toast } from '@keiko/ui-web/components/sonner'
import { useRef, useState } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure, useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { ContextChip } from '../context/ContextChip'
import { ComposerTools } from './ComposerTools'
import { SendButton } from './SendButton'

/** The message box: its attached items, the text, the tools, send and stop. */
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
  coldTokens,
}: {
  chatId: string
  context: readonly ContextItem[]
  search: boolean
  running: boolean
  draft: string
  onDraft: (text: string) => void
  onSend: (text: string) => void
  onStop: () => void
  ensureChat: () => Promise<void>
  coldTokens: number | null
}) {
  const t = useT()
  const run = useRun()
  const phone = usePhone()
  const fileInput = useRef<HTMLInputElement>(null)
  const { attaching, attach } = useAttach(chatId)
  const fail = (error: unknown) => reportFailure(t, error)
  const { bus } = useDevice()
  const setSearch = (on: boolean) =>
    void ensureChat()
      .then(() => bus.execute('ai.chat.search.set', { chatId, on }))
      .catch(fail)
  const send = () => {
    const text = draft.trim()
    if (!text || running || attaching > 0) return
    onSend(text)
  }
  return (
    <div className="rounded-xl border border-line bg-surface shadow-raised focus-within:border-ink-4/50">
      {context.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-3 pt-3">
          {context.map((item, i) => (
            <ContextChip
              key={i}
              item={item}
              onRemove={() => run('ai.context.remove', { chatId, item })}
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
        className="field-sizing-content max-h-60 min-h-11 w-full resize-none bg-transparent px-3.5 py-3 text-lead text-ink-1 outline-none placeholder:text-ink-4"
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
        <ComposerTools
          search={search}
          coldTokens={coldTokens}
          onAttach={() => fileInput.current?.click()}
          onPick={(item) =>
            void ensureChat().then(() => run('ai.context.add', { chatId, items: [item] }))
          }
          onSearch={setSearch}
        />
        <SendButton
          running={running}
          disabled={!draft.trim() || attaching > 0}
          tips
          className="max-sm:size-8 max-sm:rounded-full"
          onSend={send}
          onStop={onStop}
        />
      </div>
    </div>
  )
}

/** Files go to the device's store, then into the chat's context, one at a time. */
function useAttach(chatId: string) {
  const t = useT()
  const device = useDevice()
  const [attaching, setAttaching] = useState(0)
  async function attach(files: readonly File[]) {
    for (const file of files) {
      if (!(attachmentTypes as readonly string[]).includes(file.type)) {
        toast.error(t('ask.fileType'))
        continue
      }
      setAttaching((count) => count + 1)
      try {
        const hash = await device.files.put(file)
        await device.bus.execute('ai.context.add', {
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
        reportFailure(t, error)
      } finally {
        setAttaching((count) => count - 1)
      }
    }
  }
  return { attaching, attach }
}
