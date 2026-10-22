import { DEFAULT_DECK_COLOR, DEFAULT_NEW_PER_DAY, type DeckColor } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import { useEffect, useState } from 'react'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { reportFailure, useBusy, useRun } from '@/shared/lib/device/errors'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery, useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { useSettingValue } from '@/shared/hooks/read/useSettingValue'
import { DeckSelect } from '@/shared/ui/DeckSelect'
import { ModalFooter } from '@/shared/ui/dialogs/modal/ModalFooter'
import { ModalForm } from '@/shared/ui/dialogs/modal/ModalForm'
import { Notice } from '@/shared/ui/feedback/Notice'
import { FormField } from '@/shared/ui/forms/FormField'
import { useAiEnabled } from '@/shared/hooks/ai/useAiEnabled'
import { useModalReady } from '@/shared/hooks/useModalReady'
import { DeckColorPicker } from './DeckColorPicker'
import { StartChoice } from './StartChoice'

export function NewDeckForm({
  parentId: initial,
  onClose,
  onBuilding,
}: {
  parentId: string | null
  onClose: () => void
  onBuilding: (building: boolean) => void
}) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const run = useRun()
  const [name, setName] = useState('')
  const [parentId, setParentId] = useState<string | null>(initial)
  const parent = useQueryOrNull('deck.get', parentId ? { deckId: parentId } : null)
  const [chosen, setChosen] = useState<DeckColor | null>(null)
  const color = chosen ?? (parentId && parent ? parent.color : DEFAULT_DECK_COLOR)
  const presets = useQuery('preset.list', undefined)
  const retention = useSettingValue('review.retention')
  const [busy, during] = useBusy()
  const ai = useAiEnabled()
  const [start, setStart] = useState<'empty' | 'ai'>('empty')
  const building = ai && start === 'ai'

  const inherited =
    parentId && parent
      ? {
          preset: presets?.find((p) => p.id === parent.presetId)?.name ?? null,
          newPerDay: parent.effective.newPerDay,
          retention: parent.effective.desiredRetention,
        }
      : retention !== undefined
        ? { preset: null, newPerDay: DEFAULT_NEW_PER_DAY, retention }
        : null

  const ready = Boolean(name.trim()) && !busy
  useModalReady(ready)
  useEffect(() => onBuilding(building), [building, onBuilding])

  const submit = () => {
    if (!name.trim() || busy) return
    if (building) {
      const chatId = crypto.randomUUID()
      onClose()
      void bus
        .execute('ai.deck.draft', {
          chatId,
          deck: { name: name.trim(), color, ...(parentId ? { parentId } : {}) },
        })
        .catch((error: unknown) => reportFailure(t, error))
      run('nav.ai.open', { chatId })
      return
    }
    return during(async () => {
      const { deckId } = await bus.execute('deck.create', {
        name: name.trim(),
        color,
        ...(parentId ? { parentId } : {}),
      })
      onClose()
      await bus.execute('nav.deck.open', { deckId })
    })
  }

  return (
    <ModalForm id="new-deck" onSubmit={() => void submit()}>
      <FormField htmlFor="new-deck-name" label={t('newDeck.name')}>
        <div className="flex gap-2">
          <Input
            id="new-deck-name"
            dir="auto"
            autoFocus
            value={name}
            maxLength={100}
            placeholder={t('newDeck.namePlaceholder')}
            onChange={(event) => setName(event.target.value)}
          />
          <DeckColorPicker value={color} onChange={setChosen} label={t('newDeck.color')} />
        </div>
      </FormField>
      <FormField htmlFor="new-deck-parent" label={t('newDeck.inside')}>
        <DeckSelect
          id="new-deck-parent"
          value={parentId}
          onChange={setParentId}
          none={t('newDeck.topLevel')}
        />
      </FormField>
      {ai && (
        <FormField label={t('newDeck.startWith')}>
          <StartChoice value={start} onChange={setStart} />
        </FormField>
      )}
      {inherited && (
        <FormField label={t('newDeck.settings')}>
          <Notice>
            {t(parentId ? 'newDeck.inheritsParent' : 'newDeck.inheritsReview', {
              preset: inherited.preset ?? t('deck.noPreset'),
              newPerDay: format.number(inherited.newPerDay),
              retention: format.percent(inherited.retention),
            })}
          </Notice>
        </FormField>
      )}
      <ModalFooter note={t('newDeck.later')} onCancel={onClose}>
        <Button type="submit" disabled={!name.trim() || busy}>
          {t(building ? 'newDeck.build' : 'newDeck.create')}
        </Button>
      </ModalFooter>
    </ModalForm>
  )
}
