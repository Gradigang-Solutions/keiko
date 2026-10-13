import { normalizeTopicPath, TOPIC_SEPARATOR } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { Dialog, DialogFooter } from '@keiko/ui-web/components/dialog'
import { Input } from '@keiko/ui-web/components/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { useEffect, useState } from 'react'
import { useDevice } from '../deviceContext'
import { MarkdownField } from '../editor/MarkdownField'
import { reportFailure } from '../errors'
import { useT } from '../language'
import { useQuery } from '../read'
import { FieldLabel, ModalFrame, NONE } from './shared'

/**
 * New topic (10b): a name under an optional parent (the tag path), a display title and a summary.
 * Its material comes with the topic page (W6).
 */
export function NewTopicDialog({
  request,
  onClose,
}: {
  request: { parentId?: string | undefined } | null
  onClose: () => void
}) {
  const t = useT()
  const [canSubmit, setCanSubmit] = useState(false)
  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <ModalFrame
        title={t('newTopic.title')}
        description={t('newTopic.body')}
        width="sm:max-w-[600px]"
        phoneLayout="sheet"
        form="new-topic"
        action={t('newTopic.createShort')}
        canSubmit={canSubmit}
        onCancel={onClose}
      >
        {request && (
          <NewTopicForm
            parentId={request.parentId ?? null}
            onClose={onClose}
            onReady={setCanSubmit}
          />
        )}
      </ModalFrame>
    </Dialog>
  )
}

function NewTopicForm({
  parentId: initial,
  onClose,
  onReady,
}: {
  parentId: string | null
  onClose: () => void
  /** Whether the form can be submitted, for a submit button outside it (on a phone). */
  onReady: (ready: boolean) => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const topics = useQuery('topic.list', { sort: 'name' })
  const [parentId, setParentId] = useState<string | null>(initial)
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [busy, setBusy] = useState(false)
  const parent = topics?.find((topic) => topic.id === parentId)
  const path = name.trim()
    ? normalizeTopicPath(parent ? `${parent.path}${TOPIC_SEPARATOR}${name}` : name)
    : null
  const existing = path ? topics?.find((topic) => topic.path === path) : undefined

  const ready = path !== null && !busy
  useEffect(() => onReady(ready), [ready, onReady])

  const submit = async () => {
    if (!path || busy) return
    setBusy(true)
    try {
      const { topicId } = await bus.execute('topic.create', {
        path,
        ...(title.trim() ? { title: title.trim() } : {}),
        ...(summary.trim() ? { summary } : {}),
      })
      onClose()
      await bus.execute('nav.topic.open', { topicId })
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      id="new-topic"
      className="flex flex-col gap-[18px]"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="new-topic-parent">{t('newTopic.parent')}</FieldLabel>
          <Select
            value={parentId ?? NONE}
            onValueChange={(id) => setParentId(id === NONE ? null : id)}
          >
            <SelectTrigger id="new-topic-parent" className="w-full font-mono text-[12.5px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>
                <span className="font-sans">{t('newTopic.noParent')}</span>
              </SelectItem>
              {(topics ?? []).map((topic) => (
                <SelectItem key={topic.id} value={topic.id}>
                  <span dir="auto" className="font-mono text-[12.5px]">
                    {topic.path}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="new-topic-name">{t('newTopic.name')}</FieldLabel>
          <Input
            id="new-topic-name"
            dir="auto"
            autoFocus
            className="font-mono text-[12.5px]"
            value={name}
            placeholder="krebs-cycle"
            aria-invalid={name.trim() !== '' && path === null}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </div>
      <div className="flex items-center gap-2 text-[12.5px] text-ink-4">
        {path ? (
          <>
            <span dir="auto" className="rounded-md bg-pane px-1.5 py-0.5 font-mono text-ink-2">
              {path}
            </span>
            {existing ? t('newTopic.exists', { count: existing.cards }) : t('newTopic.noCards')}
          </>
        ) : (
          name.trim() !== '' && <span className="text-red">{t('newTopic.invalid')}</span>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="new-topic-title">{t('newTopic.displayTitle')}</FieldLabel>
        <Input
          id="new-topic-title"
          dir="auto"
          className="font-serif text-[16px]"
          value={title}
          placeholder={t('newTopic.titlePlaceholder')}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <MarkdownField
        label={t('newTopic.summary')}
        value={summary}
        onChange={setSummary}
        defaultMode="split"
      />
      <DialogFooter className="hidden items-center gap-3 sm:flex sm:justify-start">
        <span className="text-[12px] text-ink-4">{t('newTopic.byTagging')}</span>
        <Button type="button" variant="ghost" className="ms-auto" onClick={onClose}>
          {t('dialog.cancel')}
        </Button>
        <Button type="submit" disabled={!path || busy}>
          {t('newTopic.create')}
        </Button>
      </DialogFooter>
    </form>
  )
}
