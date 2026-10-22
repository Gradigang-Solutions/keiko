import { normalizeTopicPath, TOPIC_SEPARATOR } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import { useState } from 'react'
import { ModalFooter } from '@/components/dialogs/modal/ModalFooter'
import { ModalForm } from '@/components/dialogs/modal/ModalForm'
import { useModalReady } from '@/components/dialogs/modal/useModalReady'
import { FormField } from '@/components/forms/FormField'
import { MarkdownField } from '@/components/markdownField/MarkdownField'
import { useAddMaterial } from '@/features/material'
import { useDevice } from '@/lib/device/DeviceContext'
import { useBusy } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { PendingMaterials } from './PendingMaterials'
import { TopicParentSelect } from './TopicParentSelect'

/** Creates the topic, adds the picked files and links to it, then opens it. */
export function NewTopicForm({
  parentId: initial,
  onClose,
}: {
  parentId: string | null
  onClose: () => void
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
  const [busy, during] = useBusy()
  const material = useAddMaterial()
  const parent = topics?.find((topic) => topic.id === parentId)
  const path = name.trim()
    ? normalizeTopicPath(parent ? `${parent.path}${TOPIC_SEPARATOR}${name}` : name)
    : null
  const existing = path ? topics?.find((topic) => topic.path === path) : undefined
  useModalReady(path !== null && !busy)

  const submit = () => {
    if (!path || busy) return
    return during(async () => {
      const { topicId } = await bus.execute('topic.create', {
        path,
        ...(title.trim() ? { title: title.trim() } : {}),
        ...(summary.trim() ? { summary } : {}),
      })
      await material.addFiles(topicId, files)
      for (const link of links) await material.addLink(topicId, link)
      onClose()
      await bus.execute('nav.topic.open', { topicId })
    })
  }

  return (
    <ModalForm id="new-topic" onSubmit={() => void submit()}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TopicParentSelect topics={topics ?? []} value={parentId} onChange={setParentId} />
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
      <PendingMaterials files={files} links={links} onFiles={setFiles} onLinks={setLinks} />
      <ModalFooter note={t('newTopic.byTagging')} onCancel={onClose}>
        <Button type="submit" disabled={!path || busy}>
          {t('newTopic.create')}
        </Button>
      </ModalFooter>
    </ModalForm>
  )
}
