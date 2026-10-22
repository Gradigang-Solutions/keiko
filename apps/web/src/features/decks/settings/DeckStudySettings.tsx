import type { EffectiveDeckSettings } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { useEffect, useState } from 'react'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useLongChanges } from '@/components/dialogs/longChange/useLongChanges'
import { StudySettings } from './StudySettings'
import { editedSettings, type Own } from './settingsDraft'

/** A deck's study settings, edited as a draft that Save applies. */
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
