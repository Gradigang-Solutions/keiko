import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { Section } from '@/components/panel/Section'
import { ChevronForward } from '@/components/rows/ChevronForward'
import { DetailRow } from './DetailRow'

/** The note types of a deck's notes; a built-in one doesn't open. */
export function DeckNoteTypes({
  noteTypes,
  phone,
}: {
  noteTypes: readonly { id: string; name: string; builtIn: boolean; notes: number }[]
  phone: boolean
}) {
  const t = useT()
  const run = useRun()
  if (noteTypes.length === 0) return null
  return (
    <Section title={t('decks.noteTypes')} heading="label">
      {noteTypes.map((type) => (
        <DetailRow
          key={type.id}
          disabled={type.builtIn}
          className="disabled:hover:bg-transparent"
          onClick={() => run('nav.noteType.open', { noteTypeId: type.id })}
        >
          <span dir="auto" className="min-w-0 flex-1 truncate text-ui">
            {type.name}
          </span>
          {type.builtIn && (
            <span className="text-meta text-ink-4">{t('noteTypes.builtInGroup')}</span>
          )}
          <span className="text-meta text-ink-4">
            {t('settings.notesCount', { count: type.notes })}
          </span>
          {phone && !type.builtIn && <ChevronForward />}
        </DetailRow>
      ))}
    </Section>
  )
}
