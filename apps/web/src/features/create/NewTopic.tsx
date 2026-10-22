import { normalizeTopicPath, TOPIC_SEPARATOR } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import { SelectItem } from '@keiko/ui-web/components/select'
import { FileText, Link2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { MarkdownField } from '@/features/editor'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { AddLinkForm, MATERIAL_TYPES, useAddMaterial } from '@/features/topics'
import { ModalFrame } from '@/components/ModalFrame'
import { DropZone } from '@/components/DropZone'
import { IconButton } from '@/components/buttons/IconButton'
import { ModalFooter } from '@/components/dialogs/modal/ModalFooter'
import { ModalForm } from '@/components/dialogs/modal/ModalForm'
import { FormField } from '@/components/forms/FormField'
import { NullableSelect } from '@/components/forms/select/NullableSelect'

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
    <ModalFrame
      open={request !== null}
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
  )
}

function NewTopicForm({
  parentId: initial,
  onClose,
  onReady,
}: {
  parentId: string | null
  onClose: () => void
  onReady: (ready: boolean) => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const topics = useQuery('topic.list', { sort: 'name' })
  const [parentId, setParentId] = useState<string | null>(initial)
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [links, setLinks] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const material = useAddMaterial()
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
      await material.addFiles(topicId, files)
      for (const link of links) await material.addLink(topicId, link)
      onClose()
      await bus.execute('nav.topic.open', { topicId })
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalForm id="new-topic" onSubmit={() => void submit()}>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField htmlFor="new-topic-parent" label={t('newTopic.parent')}>
          <NullableSelect
            id="new-topic-parent"
            mono
            value={parentId}
            none={t('newTopic.noParent')}
            onChange={setParentId}
          >
            {(topics ?? []).map((topic) => (
              <SelectItem key={topic.id} value={topic.id}>
                <span dir="auto" className="font-mono text-ui">
                  {topic.path}
                </span>
              </SelectItem>
            ))}
          </NullableSelect>
        </FormField>
        <FormField htmlFor="new-topic-name" label={t('newTopic.name')}>
          <Input
            id="new-topic-name"
            dir="auto"
            autoFocus
            className="font-mono text-ui"
            value={name}
            placeholder="krebs-cycle"
            aria-invalid={name.trim() !== '' && path === null}
            onChange={(event) => setName(event.target.value)}
          />
        </FormField>
      </div>
      <div className="flex items-center gap-2 text-ui text-ink-4">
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
      <FormField htmlFor="new-topic-title" label={t('newTopic.displayTitle')}>
        <Input
          id="new-topic-title"
          dir="auto"
          className="font-serif text-reading"
          value={title}
          placeholder={t('newTopic.titlePlaceholder')}
          onChange={(event) => setTitle(event.target.value)}
        />
      </FormField>
      <MarkdownField
        label={t('newTopic.summary')}
        value={summary}
        onChange={setSummary}
        defaultMode="split"
      />
      <FormField gap="2" label={t('material.section')} hint={t('material.sectionHint')}>
        <DropZone
          accept={MATERIAL_TYPES}
          title={t('topic.dropFiles')}
          detail={t('newTopic.browseFiles')}
          onFiles={(added) => setFiles((current) => [...current, ...added])}
        />
        <AddLinkForm
          onAdd={async (url) => {
            setLinks((current) =>
              current.includes(url.trim()) ? current : [...current, url.trim()],
            )
            return true
          }}
        />
        {(files.length > 0 || links.length > 0) && (
          <ul className="flex flex-col gap-1">
            {[
              ...files.map((file, i) => ({
                key: `f${i}`,
                icon: <FileText className="size-3.5" />,
                text: file.name,
                remove: () => setFiles((current) => current.filter((_, j) => j !== i)),
              })),
              ...links.map((link) => ({
                key: link,
                icon: <Link2 className="size-3.5" />,
                text: link,
                remove: () => setLinks((current) => current.filter((l) => l !== link)),
              })),
            ].map((entry) => (
              <li
                key={entry.key}
                className="flex items-center gap-2 rounded-md bg-pane px-2.5 py-1.5 text-ui text-ink-2"
              >
                {entry.icon}
                <span dir="auto" className="min-w-0 flex-1 truncate">
                  {entry.text}
                </span>
                <IconButton
                  label={t('topics.remove', { topic: entry.text })}
                  size="sm"
                  inkOnHover
                  className="-my-1 -me-1.5"
                  onClick={entry.remove}
                >
                  <X className="size-3.5" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </FormField>
      <ModalFooter note={t('newTopic.byTagging')} onCancel={onClose}>
        <Button type="submit" disabled={!path || busy}>
          {t('newTopic.create')}
        </Button>
      </ModalFooter>
    </ModalForm>
  )
}
