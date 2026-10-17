import { isWithinTopic, normalizeTopicPath } from '@keiko/core'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@keiko/ui-web/components/alert-dialog'
import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@keiko/ui-web/components/context-menu'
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Input } from '@keiko/ui-web/components/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { cn } from 'cn'
import { MoreHorizontal, Pin } from 'lucide-react'
import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'

/** What the menu acts on. */
export interface MenuTopic {
  id: string
  path: string
  pinned: boolean
}

type Open = 'rename' | 'merge' | 'delete' | null

type ItemProps = { onSelect: () => void; className?: string; children: ReactNode }

/** The menu's items, in a dropdown or a context menu (each brings its own item components). */
function Items({
  topic,
  Item,
  Separator,
  onOpen,
}: {
  topic: MenuTopic
  Item: ComponentType<ItemProps>
  Separator: ComponentType
  onOpen: (open: Open) => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const fail = (error: unknown) => reportFailure(t, error)
  return (
    <>
      <Item onSelect={() => onOpen('rename')}>{t('topic.rename')}</Item>
      <Item onSelect={() => onOpen('merge')}>{t('topic.merge')}</Item>
      <Item
        onSelect={() =>
          void bus
            .execute(topic.pinned ? 'topic.unpin' : 'topic.pin', { topicId: topic.id })
            .catch(fail)
        }
      >
        {topic.pinned ? t('topic.unpin') : t('topic.pin')}
      </Item>
      <Separator />
      <Item className="text-red" onSelect={() => onOpen('delete')}>
        {t('topic.delete')}
      </Item>
    </>
  )
}

/**
 * The topic's pin: pinned, it stays shown and darker; unpinned, it's dim, and with `reveal` only
 * shows while its row is hovered or it has focus (never on touch, where the row's long press
 * pins). A click pins or unpins.
 */
export function PinToggle({
  topic,
  reveal = false,
  className,
}: {
  topic: { id: string; pinned: boolean }
  reveal?: boolean
  className?: string
}) {
  const t = useT()
  const { bus } = useDevice()
  const label = topic.pinned ? t('topic.unpin') : t('topic.pin')
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={topic.pinned}
      title={label}
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded transition-opacity [&_svg]:size-3',
        topic.pinned ? 'text-ink-2 hover:text-ink-1' : 'text-faint hover:text-ink-3',
        !topic.pinned &&
          reveal &&
          'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:hidden',
        className,
      )}
      onClick={() =>
        void bus
          .execute(topic.pinned ? 'topic.unpin' : 'topic.pin', { topicId: topic.id })
          .catch((error: unknown) => reportFailure(t, error))
      }
    >
      <Pin className={cn(topic.pinned && 'fill-current')} />
    </button>
  )
}

/** The topic's ⋯ menu (beside its tag chip): rename or move, merge, pin, delete. */
export function TopicMenu({ topic }: { topic: MenuTopic }) {
  const t = useT()
  const [open, setOpen] = useState<Open>(null)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t('topic.actions')}
            className="flex size-7 items-center justify-center rounded-md text-ink-3 hover:bg-pane"
          >
            <MoreHorizontal className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <Items
            topic={topic}
            Item={DropdownMenuItem}
            Separator={DropdownMenuSeparator}
            onOpen={setOpen}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      <TopicDialogs topic={topic} open={open} onClose={() => setOpen(null)} />
    </>
  )
}

/** The same menu on a right-click (a long press on touch) of `children`, a row of the tree. */
export function TopicContextMenu({ topic, children }: { topic: MenuTopic; children: ReactNode }) {
  const [open, setOpen] = useState<Open>(null)
  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
        <ContextMenuContent>
          <Items
            topic={topic}
            Item={ContextMenuItem}
            Separator={ContextMenuSeparator}
            onOpen={setOpen}
          />
        </ContextMenuContent>
      </ContextMenu>
      <TopicDialogs topic={topic} open={open} onClose={() => setOpen(null)} />
    </>
  )
}

function TopicDialogs({
  topic,
  open,
  onClose,
}: {
  topic: MenuTopic
  open: Open
  onClose: () => void
}) {
  return (
    <>
      <RenameTopicDialog topic={topic} open={open === 'rename'} onClose={onClose} />
      <MergeTopicDialog topic={topic} open={open === 'merge'} onClose={onClose} />
      <DeleteTopicDialog topic={topic} open={open === 'delete'} onClose={onClose} />
    </>
  )
}

/** Rename or move: the topic's whole path, its subtopics following it. */
function RenameTopicDialog({
  topic,
  open,
  onClose,
}: {
  topic: MenuTopic
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [text, setText] = useState(topic.path)
  useEffect(() => {
    if (open) setText(topic.path)
  }, [open, topic.path])
  const path = text.trim() ? normalizeTopicPath(text) : null
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('topic.renameTitle')}</DialogTitle>
          <DialogDescription>{t('topic.renameBody')}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (!path) return
            bus
              .execute('topic.rename', { topicId: topic.id, path })
              .then(onClose)
              .catch((error: unknown) => reportFailure(t, error))
          }}
        >
          <Input
            dir="auto"
            autoFocus
            className="font-mono text-[12.5px]"
            value={text}
            aria-invalid={text.trim() !== '' && path === null}
            onChange={(event) => setText(event.target.value)}
          />
          {text.trim() !== '' && path === null && (
            <p className="text-[12.5px] text-red">{t('newTopic.invalid')}</p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('dialog.cancel')}
            </Button>
            <Button type="submit" disabled={!path || path === topic.path}>
              {t('topic.renameAction')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Merge into another topic: its cards, subtopics and material go there. */
function MergeTopicDialog({
  topic,
  open,
  onClose,
}: {
  topic: MenuTopic
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const topics = useQuery('topic.list', open ? { sort: 'name' } : null)
  const [target, setTarget] = useState<string | null>(null)
  useEffect(() => {
    if (open) setTarget(null)
  }, [open])
  // Not into itself or one of its subtopics.
  const targets = (topics ?? []).filter((other) => !isWithinTopic(other.path, topic.path))
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('topic.mergeTitle', { topic: topic.path })}</DialogTitle>
          <DialogDescription>{t('topic.mergeBody')}</DialogDescription>
        </DialogHeader>
        <Select value={target ?? ''} onValueChange={setTarget}>
          <SelectTrigger className="w-full font-mono text-[12.5px]">
            <SelectValue placeholder={t('topic.mergeChoose')} />
          </SelectTrigger>
          <SelectContent>
            {targets.map((other) => (
              <SelectItem key={other.id} value={other.id}>
                <span dir="auto" className="font-mono text-[12.5px]">
                  {other.path}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t('dialog.cancel')}
          </Button>
          <Button
            disabled={target === null}
            onClick={() => {
              if (!target) return
              bus
                .execute(
                  'topic.merge',
                  { sourceId: topic.id, targetId: target },
                  { confirmed: true },
                )
                .then(() => {
                  onClose()
                  return bus.execute('nav.topic.open', { topicId: target })
                })
                .catch((error: unknown) => reportFailure(t, error))
            }}
          >
            {t('topic.mergeAction')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Delete the topic, its subtopics and their material; its cards keep the tag unless asked. */
function DeleteTopicDialog({
  topic,
  open,
  onClose,
}: {
  topic: MenuTopic
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [untag, setUntag] = useState(false)
  useEffect(() => {
    if (open) setUntag(false)
  }, [open])
  // Its cards (subtopics' included), read when the dialog opens.
  const cards = useQuery('topic.get', open ? { topicId: topic.id } : null)?.cards ?? 0
  return (
    <AlertDialog open={open} onOpenChange={(on) => !on && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('topic.deleteTitle', { topic: topic.path })}</AlertDialogTitle>
          <AlertDialogDescription>{t('topic.deleteBody')}</AlertDialogDescription>
        </AlertDialogHeader>
        {cards > 0 && (
          <label className="flex items-center gap-2.5 text-[13.5px]">
            <Checkbox checked={untag} onCheckedChange={(on) => setUntag(on === true)} />
            {t('topic.deleteUntag', { count: cards })}
          </label>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-red text-on-red hover:bg-red/90"
            onClick={() =>
              void bus
                .execute(
                  'topic.delete',
                  { topicId: topic.id, untagNotes: untag },
                  { confirmed: true },
                )
                .then(() => bus.execute('nav.topics.open'))
                .catch((error: unknown) => reportFailure(t, error))
            }
          >
            {t('topic.delete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
