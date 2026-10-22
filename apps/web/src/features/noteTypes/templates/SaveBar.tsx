import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { useEffect, useState } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { messageOf } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { Pill } from '@/components/controls/Pill'
import type { DraftChanges } from '../draft'
import { useNoteTypeDraft } from '../NoteTypeDraft'

const EFFECT_DELAY = 400

type Effect = { added: number; removed: number; restyled: number } | { error: string }

/** Not saved, what saving would change, Discard and Save. */
export function SaveBar() {
  const t = useT()
  const format = useFormat()
  const { dirty, changes, discard, save, saving } = useNoteTypeDraft()
  const effect = useSaveEffect(changes, dirty)
  const refused = effect !== undefined && 'error' in effect
  const count = (key: Parameters<typeof t>[0], n: number) =>
    t(key, { count: n, shown: format.number(n) })
  const effectText =
    effect === undefined
      ? t('noteTypes.checking')
      : 'error' in effect
        ? effect.error
        : [
            count('noteTypes.effectLook', effect.restyled),
            effect.added > 0 ? count('noteTypes.effectAdds', effect.added) : null,
            effect.removed > 0 ? count('noteTypes.effectRemoves', effect.removed) : null,
          ]
            .filter(Boolean)
            .join(' ')
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2.5 border-t border-line px-4 py-3 sm:px-5',
        dirty && 'bg-amber/5',
      )}
    >
      {dirty ? (
        <>
          <Pill tone="warn" caps radius="md">
            {t('noteTypes.notSaved')}
          </Pill>
          <span
            className={cn('min-w-0 flex-[1_1_220px] text-ui', refused ? 'text-red' : 'text-ink-2')}
          >
            {effectText}
          </span>
          <Button variant="ghost" onClick={discard}>
            {t('noteTypes.discard')}
          </Button>
          <Button disabled={saving || refused || effect === undefined} onClick={() => void save()}>
            {t('noteTypes.save')}
          </Button>
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 text-ui text-ink-4">{t('noteTypes.saveHint')}</span>
          <Button disabled>{t('noteTypes.save')}</Button>
        </>
      )}
    </div>
  )
}

/** What saving would do, run in a rolled-back transaction once typing pauses. */
function useSaveEffect(changes: DraftChanges | null, dirty: boolean): Effect | undefined {
  const device = useDevice()
  const [effect, setEffect] = useState<Effect>()
  const changesKey = JSON.stringify(changes)
  useEffect(() => {
    if (!changes || !dirty) {
      setEffect(undefined)
      return
    }
    let live = true
    const timer = setTimeout(() => {
      device
        .preview('noteType.update', changes)
        .then(({ result, cards }) => live && setEffect({ ...cards, restyled: result.restyled }))
        .catch((error: unknown) => {
          if (live) setEffect({ error: messageOf(error) })
        })
    }, EFFECT_DELAY)
    return () => {
      live = false
      clearTimeout(timer)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- by value (`changesKey`)
  }, [changesKey, dirty])
  return effect
}
