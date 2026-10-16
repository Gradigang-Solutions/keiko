import { Switch } from '@keiko/ui-web/components/switch'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useNoteTypeName } from '@/lib/noteTypes'
import { useQuery } from '@/lib/read'
import { Group, Row, SettingsPage } from './rows'

/**
 * Note types (08): each with its notes and whether its cards take the theme's colours over a plain
 * white background and black text its styling sets. Built-in types set none.
 */
export function NoteTypeSettings() {
  const t = useT()
  const { bus } = useDevice()
  const typeName = useNoteTypeName()
  const types = useQuery('noteType.list', undefined)
  return (
    <SettingsPage title={t('settings.noteTypes')} subtitle={t('settings.noteTypesSubtitle')}>
      <Group title={t('settings.themeColors')} caption={t('settings.themeColorsCaption')}>
        {(types ?? []).map((type) => (
          <Row
            key={type.id}
            label={typeName(type)}
            htmlFor={`note-type-${type.id}`}
            description={
              type.builtIn
                ? `${t('settings.builtIn')} · ${t('settings.notesCount', { count: type.notes })}`
                : t('settings.notesCount', { count: type.notes })
            }
          >
            {!type.builtIn && (
              <Switch
                id={`note-type-${type.id}`}
                checked={type.themeColors}
                onCheckedChange={(themeColors) =>
                  void bus
                    .execute('noteType.update', { noteTypeId: type.id, themeColors })
                    .catch((error: unknown) => reportFailure(t, error))
                }
              />
            )}
          </Row>
        ))}
      </Group>
    </SettingsPage>
  )
}
