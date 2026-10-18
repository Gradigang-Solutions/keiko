import type { HistoryStep } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { Button } from '@keiko/ui-web/components/button'
import type { ReactNode } from 'react'
import { Row } from '@/components/SettingRow'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useMinute, useQuery } from '@/lib/read'
import { Group, SettingsPage } from './rows'

/**
 * History (08): this device's undo history. The changes Undo takes back, the latest first, each
 * with what it changed and how long ago; the latest has Undo, however old (⌘Z leaves a change
 * made more than ten minutes ago, its toast leading here). Above them, the changes undone that
 * Redo does again, the next one with Redo.
 */
export function HistorySettings() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const steps = useQuery('app.history.list', undefined)
  const now = useMinute() * 60_000
  const fail = (error: unknown) => reportFailure(t, error)

  const row = (step: HistoryStep, action: ReactNode) => {
    const key = `command.${step.commandId}` as MessageKey
    return (
      <Row
        key={step.runId}
        label={t(key) === key ? step.commandId : t(key)}
        description={
          <>
            {step.subject && (
              <>
                <span dir="auto">{step.subject}</span>
                {' · '}
              </>
            )}
            {format.ago(step.at, Math.max(now, step.at))}
          </>
        }
      >
        {action}
      </Row>
    )
  }

  return (
    <SettingsPage title={t('settings.history')} subtitle={t('history.subtitle')}>
      {steps && steps.redo.length > 0 && (
        <Group title={t('history.undone')}>
          {steps.redo.map((step, i) =>
            row(
              step,
              i === 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void bus.execute('app.redo').catch(fail)}
                >
                  {t('undo.redo')}
                </Button>
              ),
            ),
          )}
        </Group>
      )}
      <Group title={t('history.canUndo')}>
        {steps?.undo.length === 0 ? (
          <p className="px-5 py-4 text-[13px] text-ink-4">{t('history.empty')}</p>
        ) : (
          steps?.undo.map((step, i) =>
            row(
              step,
              i === 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void bus.execute('app.undo', { runId: step.runId }).catch(fail)}
                >
                  {t('undo.undo')}
                </Button>
              ),
            ),
          )
        )}
      </Group>
    </SettingsPage>
  )
}
