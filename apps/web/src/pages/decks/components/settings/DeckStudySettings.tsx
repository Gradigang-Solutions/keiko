import type { QueryMap } from '@keiko/commands'
import { useState } from 'react'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'
import { useT } from '@/shared/hooks/i18n/useT'
import { useLongChanges } from '@/shared/hooks/useLongChanges'
import {
  editedSettings,
  editsReach,
  type Own,
  shownSettings,
  StudySettings,
  withEdit,
} from '@/features/decks'
import { LeaveDialog } from './LeaveDialog'
import { SaveBar } from './SaveBar'

export function DeckStudySettings({
  deck,
  phone,
}: {
  deck: QueryMap['deck.get']['result']
  phone: boolean
}) {
  const t = useT()
  const long = useLongChanges()
  const [draft, setDraft] = useState<Own>({})
  const saved = deck.settings as Own
  const { inherited } = deck
  const own = { ...saved, ...draft }
  const edits = editedSettings(draft, saved)
  const count = Object.keys(edits).length
  useOpenWork(count > 0)
  const save = () =>
    long
      .run('deck.settings.update', { deckId: deck.id, ...edits })
      .then((done) => {
        // A declined recalculation keeps the edits.
        if (done) setDraft({})
        return done
      })
      .catch((error: unknown) => {
        reportFailure(t, error)
        return false
      })
  return (
    <>
      <StudySettings
        effective={shownSettings(own, inherited)}
        own={own}
        inherited={inherited}
        edits={edits}
        subdecks={deck.subdecks}
        parentLimits={deck.parentLimits}
        onSet={(key, value) => setDraft((now) => withEdit(now, saved, inherited, key, value))}
      />
      {count > 0 && (
        <>
          <SaveBar
            edits={count}
            subdecks={editsReach(edits, deck)}
            phone={phone}
            onDiscard={() => setDraft({})}
            onSave={() => void save()}
          />
          <LeaveDialog onSave={save} />
        </>
      )}
    </>
  )
}
