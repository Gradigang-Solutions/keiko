import { Button } from '@keiko/ui-web/components/button'
import { AlignLeft, Pencil, Sparkle } from 'lucide-react'
import { useState } from 'react'
import { AskAiButton } from '@/components/buttons/AskAiButton'
import { TextLink } from '@/components/buttons/TextLink'
import { MarkdownView } from '@/components/cards/MarkdownView'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { MarkdownField } from '@/components/markdownField/MarkdownField'
import { Panel } from '@/components/panel/Panel'
import { Section } from '@/components/panel/Section'
import { useAskAi } from '@/lib/ai/useAskAi'
import { useT } from '@/lib/i18n/useT'
import type { Topic } from '../useTopic'
import { useTopicEdits } from '../useTopicEdits'

/** The summary: its editor while editing, the text (clamped on phone until "read full") or a note. */
export function TopicSummary({ topic, phone = false }: { topic: Topic; phone?: boolean }) {
  const t = useT()
  const edits = useTopicEdits()
  const [draft, setDraft] = useState<string | null>(null)
  const [full, setFull] = useState(false)
  const askAi = useAskAi()
  const save = () => {
    if (draft !== null) edits.saveSummary(topic.id, draft, () => setDraft(null))
  }
  return (
    <Section
      title={t('topic.summary')}
      note={
        draft === null &&
        topic.summary && (
          <span className="flex items-center gap-1.5 text-meta text-ink-4">
            {topic.summaryDrafted ? (
              <>
                <Sparkle className="size-3 text-brand-text" />
                {t('material.drafted')}
              </>
            ) : (
              <>
                <AlignLeft className="size-3" />
                {t('material.note')}
              </>
            )}
          </span>
        )
      }
      end={
        draft === null && (
          <div className="flex gap-2">
            {!topic.summary && askAi && (
              <AskAiButton onClick={() => askAi.draftMaterial(topic.id)}>
                {t('topic.draftWithAi')}
              </AskAiButton>
            )}
            <Button variant="outline" size="sm" onClick={() => setDraft(topic.summary ?? '')}>
              <Pencil />
              {topic.summary ? t('topic.edit') : t('topic.writeSummary')}
            </Button>
          </div>
        )
      }
    >
      {draft !== null ? (
        <div className="flex flex-col gap-3">
          <MarkdownField
            label={t('topic.summary')}
            value={draft}
            onChange={setDraft}
            defaultMode={phone ? 'write' : 'split'}
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDraft(null)}>
              {t('dialog.cancel')}
            </Button>
            <Button onClick={save}>{t('editor.save')}</Button>
          </div>
        </div>
      ) : topic.summary ? (
        <Panel pad="normal">
          <div className="mx-auto max-w-review">
            <MarkdownView source={topic.summary} clamp={phone && !full} />
            {phone && !full && (
              <TextLink className="mt-2" onClick={() => setFull(true)}>
                {t('topic.readFull')}
              </TextLink>
            )}
          </div>
        </Panel>
      ) : (
        <EmptyNote align="start">{t('topic.noSummary')}</EmptyNote>
      )}
    </Section>
  )
}
