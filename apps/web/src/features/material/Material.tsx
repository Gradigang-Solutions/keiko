import type { MaterialKind } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Input } from '@keiko/ui-web/components/input'
import { toast } from '@keiko/ui-web/components/sonner'
import { cn } from 'cn'
import { AlignLeft, ExternalLink, FileText, Link2, MoreHorizontal, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { typedBlob } from '@/lib/files'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'

export type MaterialItem = NonNullable<ReturnType<typeof useMaterial>>[number]

export function useMaterial(topicId: string) {
  return useQuery('topic.material.list', { topicId })
}

/** What a file becomes: a PDF a document, an image an image, Markdown or text a note. */
function kindOf(file: File): MaterialKind | null {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return 'document'
  if (file.type.startsWith('image/')) return 'image'
  if (/^text\/(markdown|plain)$/.test(file.type) || /\.(md|markdown|txt)$/i.test(file.name))
    return 'note'
  return null
}

/** A file's name without its extension: the material's title. */
const titleOf = (file: File) => file.name.replace(/\.[^.]+$/, '') || file.name

/** Files the user can add as material (for file inputs). */
export const MATERIAL_TYPES = 'application/pdf,image/*,.md,.markdown,.txt,text/plain,text/markdown'

/**
 * Adds files as a topic's material: each is stored on this device first (synced before the
 * material is pushed), then added; notes are added as their text. Files of other types are
 * refused with a message.
 */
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

/** A link's text is a web address (http or https). */
export function isWebUrl(text: string) {
  try {
    const url = new URL(text.trim())
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** The address of a file of this library, for an image (null until it's read, or if missing). */
export function useFileUrl(hash: string | null): string | null | undefined {
  const { files } = useDevice()
  const [url, setUrl] = useState<{ hash: string; url: string | null }>()
  useEffect(() => {
    if (!hash) return
    let live = true
    let made: string | null = null
    files
      .get(hash)
      .then(async (blob) => {
        const typed = blob && (await typedBlob(blob))
        if (!live) return
        made = typed ? URL.createObjectURL(typed) : null
        setUrl({ hash, url: made })
      })
      .catch(() => live && setUrl({ hash, url: null }))
    return () => {
      live = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [files, hash])
  return hash && url?.hash === hash ? url.url : hash ? undefined : null
}

/** A drop zone for files (and a button to browse for them). */
export function DropZone({
  onFiles,
  title,
  detail,
  className,
  accept = MATERIAL_TYPES,
  multiple = true,
}: {
  onFiles: (files: File[]) => void
  title: string
  detail: string
  className?: string
  /** The files the picker offers (material by default). */
  accept?: string
  multiple?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <button
      type="button"
      className={cn(
        'flex items-center gap-3 rounded-xl border border-dashed border-line px-4 py-4 text-start hover:bg-pane',
        over && 'border-brand bg-brand/5',
        className,
      )}
      onClick={() => input.current?.click()}
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        onFiles([...event.dataTransfer.files])
      }}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-pane text-ink-3">
        <Upload className="size-4" />
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-[13.5px] text-ink-1">{title}</span>
        <span className="text-[12px] text-ink-4">{detail}</span>
      </span>
      <input
        ref={input}
        type="file"
        multiple={multiple}
        accept={accept}
        className="hidden"
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
    </button>
  )
}

/** A material's ⋯ menu: rename, remove. */
export function MaterialMenu({ item, className }: { item: MaterialItem; className?: string }) {
  const t = useT()
  const { bus } = useDevice()
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState(item.title)
  useEffect(() => {
    if (renaming) setTitle(item.title)
  }, [renaming, item.title])
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t('material.actions', { title: item.title })}
            className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-md text-ink-4 hover:bg-pane hover:text-ink-1',
              className,
            )}
            onClick={(event) => event.stopPropagation()}
          >
            <MoreHorizontal className="size-4" />
          </button>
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
      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('material.renameTitle')}</DialogTitle>
            <DialogDescription className="sr-only">{t('material.renameTitle')}</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              if (!title.trim()) return
              bus
                .execute('topic.material.rename', { materialId: item.id, title: title.trim() })
                .then(() => setRenaming(false))
                .catch((error: unknown) => reportFailure(t, error))
            }}
          >
            <Input dir="auto" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setRenaming(false)}>
                {t('dialog.cancel')}
              </Button>
              <Button type="submit" disabled={!title.trim() || title.trim() === item.title}>
                {t('material.rename')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** A section of the topic page: its heading, count, action, then its content. */
export function Section({
  title,
  count,
  action,
  children,
}: {
  title: string
  count?: number
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
        {count !== undefined && <span className="text-[12.5px] text-ink-4">{count}</span>}
        {action && <div className="ms-auto">{action}</div>}
      </div>
      {children}
    </section>
  )
}

/** Documents and notes as cards: an icon, the title, what's known of it. */
export function DocumentCards({ items }: { items: readonly MaterialItem[] }) {
  const t = useT()
  const { bus } = useDevice()
  return (
    <>
      {items.map((item) => (
        <div
          key={item.id}
          className="flex min-w-0 flex-[1_1_240px] items-start gap-3 rounded-xl border border-line bg-surface p-3 sm:max-w-[320px]"
        >
          <button
            type="button"
            className="flex min-w-0 flex-1 items-start gap-3 text-start"
            onClick={() =>
              void bus.execute('nav.material.open', { materialId: item.id }).catch(console.error)
            }
          >
            <span className="flex h-[72px] w-[56px] shrink-0 items-center justify-center rounded-md border border-line bg-paper text-ink-4">
              {item.kind === 'note' ? (
                <AlignLeft className="size-5" />
              ) : (
                <FileText className="size-5" />
              )}
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span dir="auto" className="line-clamp-2 text-[13.5px] font-medium text-ink-1">
                {item.title}
              </span>
              <span className="text-[12px] text-ink-4">
                {item.kind === 'note'
                  ? t('material.note')
                  : t('material.pdfHighlights', { count: item.highlights })}
              </span>
              {item.lastPage !== null && (
                <span className="text-[12px] text-ink-3">
                  {t('material.lastRead', { page: item.lastPage })}
                </span>
              )}
            </span>
          </button>
          <MaterialMenu item={item} />
        </div>
      ))}
    </>
  )
}

/** Links as rows: their title and host, opening in a new tab. */
export function LinkRows({ items }: { items: readonly MaterialItem[] }) {
  return (
    <ul className="overflow-hidden rounded-xl border border-line bg-surface">
      {items.map((item) => {
        const host = item.url ? new URL(item.url).host : ''
        return (
          <li
            key={item.id}
            className="flex items-center gap-3 border-b border-line-soft px-4 py-2.5 last:border-0"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-pane text-ink-3">
              <Link2 className="size-3.5" />
            </span>
            <a
              href={item.url ?? undefined}
              target="_blank"
              rel="noreferrer noopener"
              className="flex min-w-0 flex-1 flex-col hover:underline"
            >
              <span dir="auto" className="truncate text-[13.5px] font-medium">
                {item.title}
              </span>
              <span className="truncate text-[12px] text-ink-4">{host}</span>
            </a>
            <ExternalLink className="size-3.5 shrink-0 text-ink-4" />
            <MaterialMenu item={item} />
          </li>
        )
      })}
    </ul>
  )
}

/** An image of the topic, with its title as caption. */
export function ImageFigure({ item }: { item: MaterialItem }) {
  const t = useT()
  const { bus } = useDevice()
  const url = useFileUrl(item.blobId)
  return (
    <figure className="flex w-[260px] max-w-full flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <button
        type="button"
        className="flex h-[150px] items-center justify-center bg-pane"
        onClick={() =>
          void bus.execute('nav.material.open', { materialId: item.id }).catch(console.error)
        }
      >
        {url ? (
          <img src={url} alt={item.title} className="size-full object-cover" />
        ) : (
          <span className="text-[12px] text-ink-4">
            {url === null ? t('material.unavailable') : '…'}
          </span>
        )}
      </button>
      <figcaption className="flex items-center gap-2 px-3 py-2">
        <span dir="auto" className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2">
          {item.title}
        </span>
        <MaterialMenu item={item} />
      </figcaption>
    </figure>
  )
}

/**
 * "Add link": a field for the address, added as the topic's link. Not a form of its own: it can
 * sit in one (New topic), so Enter adds the link rather than submitting the outer form.
 */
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
