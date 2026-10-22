import type { NoteType } from '@keiko/core'
import type { ThemeMode } from '@keiko/tokens'
import { cn } from '@keiko/ui-web/lib/utils'
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { useLastAnswer } from '@/lib/read/useLastAnswer'
import { useQuery } from '@/lib/read/useQuery'
import { useTheme } from '@/theme/theme'
import { devicePlatform, type Platform } from '@/components/cards/face/platform'
import { Segmented } from '@/components/controls/Segmented'
import { Pill } from '@/components/controls/Pill'
import { Panel } from '@/components/panel/Panel'
import { PanelHeader } from '@/components/panel/PanelHeader'
import { PreviewCard } from './PreviewCard'
import { PreviewNav } from './PreviewNav'

/** The preview panel: one of the type's cards, or a sample note when it has none. */
export function NoteTypePreview({
  noteType,
  templateId,
  notes,
  side,
  onSide,
  className,
}: {
  noteType: NoteType
  templateId: string
  notes: number
  side: 'front' | 'back'
  onSide: (side: 'front' | 'back') => void
  className?: string
}) {
  const t = useT()
  const appTheme = useTheme()
  const [theme, setTheme] = useState<ThemeMode>(appTheme)
  const [platform, setPlatform] = useState<Platform>(devicePlatform)
  const { base, current, at, setAt, sample } = useShownCard(noteType, templateId, notes)
  const templateName =
    noteType.kind === 'cloze'
      ? (current?.template ?? 'C1')
      : (noteType.templates.find((template) => template.id === templateId)?.name ?? '')

  return (
    <Panel as="aside" clip="hidden" className={cn('flex flex-col', className)}>
      <PanelHeader title={t('noteTypes.preview')} look="label">
        <Segmented
          label={t('noteTypes.side')}
          value={side}
          options={[
            { value: 'front', label: t('noteTypes.front') },
            { value: 'back', label: t('noteTypes.back') },
          ]}
          onChange={onSide}
        />
        <Segmented
          label={t('noteTypes.previewTheme')}
          value={theme}
          options={[
            { value: 'light', label: t('noteTypes.light') },
            { value: 'dark', label: t('noteTypes.dark') },
          ]}
          onChange={setTheme}
        />
      </PanelHeader>
      {sample && (
        <div className="flex items-center gap-2 border-b border-line-soft bg-pane/60 px-4 py-2.5">
          <Pill tone="brand" caps radius="md">
            {t('noteTypes.sample')}
          </Pill>
          <span className="text-ui text-ink-3">
            {t(notes === 0 ? 'noteTypes.sampleBody' : 'noteTypes.sampleNoCard')}
          </span>
        </div>
      )}
      {notes > 0 && <PreviewNav base={base} current={current} at={at} notes={notes} onAt={setAt} />}
      <PreviewCard
        noteType={noteType}
        templateId={templateId}
        templateName={templateName}
        cardId={current?.cardId}
        sample={sample}
        side={side}
        theme={theme}
        platform={platform}
      />
      <div className="flex justify-center px-4 pb-4">
        <Segmented
          label={t('noteTypes.platform')}
          value={platform}
          options={[
            { value: 'win', label: t('noteTypes.platform.win') },
            { value: 'mac', label: t('noteTypes.platform.mac') },
            { value: 'linux', label: t('noteTypes.platform.linux') },
            { value: 'mobile', label: t('noteTypes.platform.mobile') },
          ]}
          onChange={setPlatform}
        />
      </div>
    </Panel>
  )
}

function useShownCard(noteType: NoteType, templateId: string, notes: number) {
  const [at, setAt] = useState(0)
  const slot = noteType.kind === 'cloze' ? undefined : templateId
  const base = { noteTypeId: noteType.id, ...(slot ? { slot } : {}) }
  // The card shown stays until the next one is read: stepping doesn't blink.
  const shown = useLastAnswer(
    useQuery('noteType.card.list', notes > 0 ? { ...base, offset: at, limit: 1 } : null),
  )
  const current = shown?.cards[0]
  useEffect(() => {
    if (shown && !current && at > 0) setAt(0)
  }, [shown, current, at])
  const sample = notes === 0 || (shown !== undefined && !current && at === 0)
  return { base, current, at, setAt, sample }
}
