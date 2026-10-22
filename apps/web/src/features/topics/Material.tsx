import type { MaterialKind } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Input } from '@keiko/ui-web/components/input'
import { toast } from '@keiko/ui-web/components/sonner'
import { ExternalLink, Link2, MoreHorizontal } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@/components/buttons/IconButton'
import { IconTile } from '@/components/controls/IconTile'
import { FormDialog } from '@/components/dialogs/FormDialog'
import { Panel } from '@/components/panel/Panel'
import { ListRow } from '@/components/rows/ListRow'
import { MaterialIcon } from '@/components/topics/MaterialIcon'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure, useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { useFileUrl } from '@/lib/media'
import { useAiEnabled } from '@/lib/ai/useAiEnabled'

export type MaterialItem = NonNullable<ReturnType<typeof useMaterial>>[number]

export function useDraftMaterial(): ((topicId: string) => void) | null {
  const run = useRun()
  const on = useAiEnabled()
  if (!on) return null
  return (topicId) => {
    const chatId = crypto.randomUUID()
    run('ai.topic.material.draft', { topicId, chatId })
    run('nav.ai.open', { chatId })
  }
}

export function useMaterial(topicId: string) {
  return useQuery('topic.material.list', { topicId })
}

function kindOf(file: File): MaterialKind | null {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return 'document'
  if (file.type.startsWith('image/')) return 'image'
  if (/^text\/(markdown|plain)$/.test(file.type) || /\.(md|markdown|txt)$/i.test(file.name))
    return 'note'
  return null
}

const titleOf = (file: File) => file.name.replace(/\.[^.]+$/, '') || file.name

export const MATERIAL_TYPES = 'application/pdf,image/*,.md,.markdown,.txt,text/plain,text/markdown'

/** Stored on this device first, so the file syncs before the material does. */
export function useAddMaterial() {
  const t = useT()
  const { bus, files: deviceFiles } = useDevice()
  return {
    async addFiles(topicId: string, files: readonly File[]) {
      for (const file of files) {
        const kind = kindOf(file)
        if (!kind) {
          toast.error(t('material.unsupported', { name: file.name }))
          continue
        }
        try {
          if (kind === 'note') {
            await bus.execute('topic.material.add', {
              topicId,
              kind,
              title: titleOf(file),
              markdown: await file.text(),
            })
          } else {
            const blobId = await deviceFiles.put(file)
            await bus.execute('topic.material.add', {
              topicId,
              kind,
              title: titleOf(file),
              blobId,
            })
          }
        } catch (error) {
          reportFailure(t, error)
        }
      }
    },
    async addLink(topicId: string, url: string) {
      try {
        await bus.execute('topic.material.add', { topicId, kind: 'link', url: url.trim() })
        return true
      } catch (error) {
        reportFailure(t, error)
        return false
      }
    },
  }
}

function isWebUrl(text: string) {
  try {
    const url = new URL(text.trim())
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function MaterialMenu({ item }: { item: MaterialItem }) {
  const t = useT()
  const { bus } = useDevice()
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState(item.title)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            label={t('material.actions', { title: item.title })}
            size="sm"
            inkOnHover
            onClick={(event) => event.stopPropagation()}
          >
            <MoreHorizontal />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
          <DropdownMenuItem onSelect={() => setRenaming(true)}>
            {t('material.rename')}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-red"
            onSelect={() =>
              void bus
                .execute('topic.material.remove', { materialId: item.id }, { confirmed: true })
                .then(() => toast(t('material.removed', { title: item.title })))
                .catch((error: unknown) => reportFailure(t, error))
            }
          >
            {t('material.remove')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FormDialog
        open={renaming}
        onClose={() => setRenaming(false)}
        onOpen={() => setTitle(item.title)}
        title={t('material.renameTitle')}
        width="sm"
        gap="4"
        submitLabel={t('material.rename')}
        submitDisabled={!title.trim() || title.trim() === item.title}
        onSubmit={() =>
          void bus
            .execute('topic.material.rename', { materialId: item.id, title: title.trim() })
            .then(() => setRenaming(false))
            .catch((error: unknown) => reportFailure(t, error))
        }
      >
        <Input dir="auto" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
      </FormDialog>
    </>
  )
}

export function DocumentCards({ items }: { items: readonly MaterialItem[] }) {
  const t = useT()
  const run = useRun()
  return (
    <>
      {items.map((item) => (
        <Panel
          key={item.id}
          pad="compact"
          className="flex-[1_1_240px] flex-row items-start sm:max-w-xs"
        >
          <button
            type="button"
            className="flex min-w-0 flex-1 items-start gap-3 text-start"
            onClick={() => run('nav.material.open', { materialId: item.id })}
          >
            <span className="flex h-[72px] w-[56px] shrink-0 items-center justify-center rounded-md border border-line bg-paper text-ink-4">
              <MaterialIcon kind={item.kind} className="size-5" />
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span dir="auto" className="line-clamp-2 text-body font-medium text-ink-1">
                {item.title}
              </span>
              <span className="text-meta text-ink-4">
                {item.kind === 'note'
                  ? t(item.drafted ? 'material.drafted' : 'material.note')
                  : t('material.pdfHighlights', { count: item.highlights })}
              </span>
            </span>
          </button>
          <MaterialMenu item={item} />
        </Panel>
      ))}
    </>
  )
}

export function LinkRows({ items }: { items: readonly MaterialItem[] }) {
  return (
    <Panel as="ul" clip="hidden">
      {items.map((item) => {
        const host = item.url ? new URL(item.url).host : ''
        return (
          <ListRow as="li" key={item.id} className="flex items-center gap-3 px-4 py-2.5">
            <IconTile icon={<MaterialIcon kind="link" />} shape="round" />
            <a
              href={item.url ?? undefined}
              target="_blank"
              rel="noreferrer noopener"
              className="flex min-w-0 flex-1 flex-col hover:underline"
            >
              <span dir="auto" className="truncate text-body font-medium">
                {item.title}
              </span>
              <span className="truncate text-meta text-ink-4">{host}</span>
            </a>
            <ExternalLink className="size-3.5 shrink-0 text-ink-4" />
            <MaterialMenu item={item} />
          </ListRow>
        )
      })}
    </Panel>
  )
}

export function ImageFigure({ item }: { item: MaterialItem }) {
  const t = useT()
  const run = useRun()
  const url = useFileUrl(item.blobId)
  return (
    <figure className="flex w-[260px] max-w-full flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <button
        type="button"
        className="flex h-[150px] items-center justify-center bg-pane"
        onClick={() => run('nav.material.open', { materialId: item.id })}
      >
        {url ? (
          <img src={url} alt={item.title} className="size-full object-cover" />
        ) : (
          <span className="text-meta text-ink-4">
            {url === null ? t('material.unavailable') : '…'}
          </span>
        )}
      </button>
      <figcaption className="flex items-center gap-2 px-3 py-2">
        <span dir="auto" className="min-w-0 flex-1 truncate text-ui text-ink-2">
          {item.title}
        </span>
        <MaterialMenu item={item} />
      </figcaption>
    </figure>
  )
}

/** Not a form of its own: it can sit in one (New topic). */
export function AddLinkForm({ onAdd }: { onAdd: (url: string) => Promise<boolean> }) {
  const t = useT()
  const [url, setUrl] = useState('')
  const submit = () => {
    if (!isWebUrl(url)) return
    void onAdd(url).then((added) => added && setUrl(''))
  }
  return (
    <div className="flex gap-2">
      <Input
        type="url"
        dir="ltr"
        value={url}
        placeholder={t('material.linkPlaceholder')}
        aria-label={t('material.addLink')}
        aria-invalid={url.trim() !== '' && !isWebUrl(url)}
        onChange={(event) => setUrl(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          submit()
        }}
      />
      <Button type="button" variant="outline" disabled={!isWebUrl(url)} onClick={submit}>
        <Link2 />
        {t('material.addLink')}
      </Button>
    </div>
  )
}
