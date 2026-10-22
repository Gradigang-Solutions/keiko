import { isWithinTopic, normalizeTopicPath } from '@keiko/core'
import { Confirm } from '@/components/Confirm'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@keiko/ui-web/components/context-menu'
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
import { cn } from '@keiko/ui-web/lib/utils'
import { MoreHorizontal, Pin } from 'lucide-react'
import { useState, type ComponentType, type ReactNode } from 'react'
import { IconButton } from '@/components/buttons/IconButton'
import { FormDialog } from '@/components/dialogs/FormDialog'
import { FormError } from '@/components/forms/FormError'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure, useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'

export interface MenuTopic {
  id: string
  path: string
  pinned: boolean
}

type Open = 'rename' | 'merge' | 'delete' | null

type ItemProps = { onSelect: () => void; className?: string; children: ReactNode }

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
  const run = useRun()
  return (
    <>
      <Item onSelect={() => onOpen('rename')}>{t('topic.rename')}</Item>
      <Item onSelect={() => onOpen('merge')}>{t('topic.merge')}</Item>
      <Item onSelect={() => run(topic.pinned ? 'topic.unpin' : 'topic.pin', { topicId: topic.id })}>
        {topic.pinned ? t('topic.unpin') : t('topic.pin')}
      </Item>
      <Separator />
      <Item className="text-red" onSelect={() => onOpen('delete')}>
        {t('topic.delete')}
      </Item>
    </>
  )
}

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
  const run = useRun()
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
      onClick={() => run(topic.pinned ? 'topic.unpin' : 'topic.pin', { topicId: topic.id })}
    >
      <Pin className={cn(topic.pinned && 'fill-current')} />
    </button>
  )
}

export function TopicMenu({ topic }: { topic: MenuTopic }) {
  const t = useT()
  const [open, setOpen] = useState<Open>(null)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label={t('topic.actions')} size="sm">
            <MoreHorizontal />
          </IconButton>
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
  const path = text.trim() ? normalizeTopicPath(text) : null
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onOpen={() => setText(topic.path)}
      title={t('topic.renameTitle')}
      description={t('topic.renameBody')}
      submitLabel={t('topic.renameAction')}
      submitDisabled={!path || path === topic.path}
      onSubmit={() => {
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
        className="font-mono text-ui"
        value={text}
        aria-invalid={text.trim() !== '' && path === null}
        onChange={(event) => setText(event.target.value)}
      />
      {text.trim() !== '' && path === null && <FormError>{t('newTopic.invalid')}</FormError>}
    </FormDialog>
  )
}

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
  const targets = (topics ?? []).filter((other) => !isWithinTopic(other.path, topic.path))
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onOpen={() => setTarget(null)}
      title={t('topic.mergeTitle', { topic: topic.path })}
      description={t('topic.mergeBody')}
      submitLabel={t('topic.mergeAction')}
      submitDisabled={target === null}
      onSubmit={() => {
        if (!target) return
        bus
          .execute('topic.merge', { sourceId: topic.id, targetId: target }, { confirmed: true })
          .then(() => {
            onClose()
            return bus.execute('nav.topic.open', { topicId: target })
          })
          .catch((error: unknown) => reportFailure(t, error))
      }}
    >
      <Select value={target ?? ''} onValueChange={setTarget}>
        <SelectTrigger className="w-full font-mono text-ui">
          <SelectValue placeholder={t('topic.mergeChoose')} />
        </SelectTrigger>
        <SelectContent>
          {targets.map((other) => (
            <SelectItem key={other.id} value={other.id}>
              <span dir="auto" className="font-mono text-ui">
                {other.path}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FormDialog>
  )
}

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
  const cards = useQuery('topic.get', open ? { topicId: topic.id } : null)?.cards ?? 0
  return (
    <Confirm
      open={open}
      onOpenChange={(on) => !on && onClose()}
      title={t('topic.deleteTitle', { topic: topic.path })}
      body={`${cards > 0 ? `${t('topic.deleteCards', { count: cards })} ` : ''}${t('topic.deleteBody')}`}
      action={t('topic.delete')}
      destructive
      onConfirm={() =>
        void bus
          .execute('topic.delete', { topicId: topic.id }, { confirmed: true })
          .then(() => bus.execute('nav.topics.open'))
          .catch((error: unknown) => reportFailure(t, error))
      }
    />
  )
}
