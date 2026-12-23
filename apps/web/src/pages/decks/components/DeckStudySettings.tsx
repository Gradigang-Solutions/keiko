import type { EffectiveDeckSettings } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { useEffect, useState } from 'react'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'
import { useT } from '@/shared/hooks/i18n/useT'
import { useLongChanges } from '@/shared/hooks/useLongChanges'
import { StudySettings } from '@/features/decks'
import { editedSettings, type Own } from '@/features/decks'

export function DeckStudySettings({
  deckId,
  settings,
  effective,
}: {
  deckId: string
  settings: Own
  effective: EffectiveDeckSettings
}) {
  const t = useT()
  const long = useLongChanges()
  const [draft, setDraft] = useState<Own>({})
  useEffect(() => setDraft({}), [deckId])
  const edits = editedSettings(draft, settings)
  const edited = Object.keys(edits).length > 0
  useOpenWork(edited)
  const shown = {
    ...effective,
    ...Object.fromEntries(Object.entries(draft).filter(([, value]) => value != null)),
  } as EffectiveDeckSettings
  const save = () =>
    void long
      .run('deck.settings.update', { deckId, ...edits })
      .then((saved) => {
        // A declined recalculation keeps the edits.
        if (saved) setDraft({})
      })
      .catch((error: unknown) => reportFailure(t, error))
  return (
    <>
      <StudySettings
        effective={shown}
        own={{ ...settings, ...draft }}
        onSet={(key, value) => setDraft((now) => ({ ...now, [key]: value }))}
      />
      {edited && (
        <div className="flex justify-end gap-2 pt-3">
          <Button variant="ghost" size="sm" onClick={() => setDraft({})}>
            {t('dialog.cancel')}
          </Button>
          <Button size="sm" onClick={save}>
            {t('decks.saveSettings')}
          </Button>
        </div>
      )}
    </>
  )
}
