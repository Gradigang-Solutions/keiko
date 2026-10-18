import {
  providerNames,
  type Connection,
  type LoggedRequest,
  type Model,
  type ProviderId,
} from '@keiko/ai'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@keiko/ui-web/components/alert-dialog'
import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import { Switch } from '@keiko/ui-web/components/switch'
import { toast } from '@keiko/ui-web/components/sonner'
import type { MessageKey } from '@keiko/i18n'
import { cn } from 'cn'
import { ArrowLeft, Lock } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { saveFile } from '@/lib/files'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { Choice } from './Preferences'
import { Group, SettingsPage, useSetting } from './rows'
import { Row, Segmented } from '@/components/SettingRow'
import { Field, number } from '@/components/StudyField'

const kinds = [
  { feature: 'explain', label: 'settings.modelExplain', body: 'settings.modelExplainBody' },
  { feature: 'chat', label: 'settings.modelChat', body: 'settings.modelChatBody' },
  {
    feature: 'generation',
    label: 'settings.modelGeneration',
    body: 'settings.modelGenerationBody',
  },
] as const

/** A query of the AI service, read again when `version` changes (it isn't in the store). */
function useAiQuery<T>(run: () => Promise<T>, version: number | string): T | null {
  const [value, setValue] = useState<T | null>(null)
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- `version` is when to read again
  useEffect(() => {
    // A slower, older read must not land over a newer one.
    let current = true
    run()
      .then((next) => current && setValue(() => next))
      .catch(console.error)
    return () => {
      current = false
    }
  }, [version])
  return value
}

/**
 * AI assistant (08b): the master switch (with what turning it on means), the providers connected
 * on this device, the model for each kind of work, behaviour, and usage in tokens.
 */
export function AiSettings() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const [enabled, setEnabled] = useSetting('ai.enabled')
  const [depth, setDepth] = useSetting('ai.explanationDepth')
  const [style, setStyle] = useSetting('ai.cardStyle')
  const [steps, setSteps] = useSetting('ai.stepLimit')
  const [chosen] = useSetting('ai.model')
  const [asking, setAsking] = useState(false)
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const connections = useAiQuery(() => bus.query('ai.provider.list'), version)
  const models = useAiQuery(
    () => bus.query('ai.model.list'),
    `${version}:${JSON.stringify(chosen ?? null)}`,
  )
  const usage = useAiQuery(() => bus.query('ai.usage.get', { days: 30 }), version)

  const setModel = (feature: (typeof kinds)[number]['feature'], model: string) =>
    void bus
      .execute('settings.ai.model.set', { value: { feature, model } })
      .then(reload)
      .catch((error: unknown) => reportFailure(t, error))

  return (
    <SettingsPage title={t('settings.ai')} subtitle={t('settings.aiSubtitle')}>
      <Group title={t('settings.aiFeatures')}>
        <Row
          label={t('settings.aiFeatures')}
          description={t('settings.aiFeaturesBody')}
          htmlFor="ai-enabled"
        >
          <Switch
            id="ai-enabled"
            checked={enabled ?? false}
            // Turning it on says first what it means (architecture/ai.md §5).
            onCheckedChange={(on) => (on ? setAsking(true) : setEnabled(false))}
          />
        </Row>
      </Group>

      <Group title={t('settings.group.providers')} caption={t('settings.providersBody')}>
        {(['anthropic', 'openai'] as const).map((provider) => (
          <ProviderRow
            key={provider}
            provider={provider}
            connection={connections?.find((c) => c.provider === provider) ?? null}
            onChange={reload}
          />
        ))}
      </Group>

      <Group title={t('settings.group.models')} caption={t('settings.modelsBody')}>
        {kinds.map((kind) => (
          <Row key={kind.feature} label={t(kind.label)} description={t(kind.body)}>
            {models && models.models.length > 0 ? (
              <Choice
                value={models.used[kind.feature] ?? undefined}
                options={models.models.map((model: Model) => ({
                  value: model.id,
                  label: model.name,
                }))}
                onChange={(model) => setModel(kind.feature, model)}
              />
            ) : (
              <span className="text-[13px] text-ink-4">{t('settings.providerNotConnected')}</span>
            )}
          </Row>
        ))}
      </Group>

      <Group title={t('settings.group.behaviour')}>
        <Row label={t('settings.previewChanges')} description={t('settings.previewChangesBody')}>
          <span className="flex items-center gap-1.5 text-[13px] text-ink-3">
            <Lock className="size-3.5" />
            {t('settings.alwaysOn')}
          </span>
        </Row>
        <Row
          label={t('settings.explanationDepth')}
          description={t('settings.explanationDepthBody')}
        >
          <Segmented
            label={t('settings.explanationDepth')}
            value={depth}
            onChange={setDepth}
            options={(['brief', 'standard', 'deep'] as const).map((value) => ({
              value,
              label: t(`settings.depth.${value}`),
            }))}
          />
        </Row>
        <Row label={t('settings.stepLimit')} description={t('settings.stepLimitBody')}>
          {steps !== undefined && (
            <Field
              value={String(steps)}
              parse={number(5, 100)}
              onCommit={(value) => setSteps(value as number)}
              suffix={t('settings.steps')}
            />
          )}
        </Row>
        <Row label={t('settings.cardStyle')} description={t('settings.cardStyleBody')}>
          <Segmented
            label={t('settings.cardStyle')}
            value={style}
            onChange={setStyle}
            options={(['atomic', 'cloze', 'mixed'] as const).map((value) => ({
              value,
              label: t(`settings.cardStyle.${value}`),
            }))}
          />
        </Row>
      </Group>

      <Group title={t('settings.group.usage')} caption={t('settings.usageBody')}>
        <Row
          label={t('settings.usageLast30')}
          description={
            usage
              ? t('settings.usageSummary', {
                  requests: usage.requests,
                  input: format.number(usage.input),
                  output: format.number(usage.output),
                })
              : undefined
          }
        >
          <Button
            size="sm"
            variant="outline"
            onClick={() => void bus.execute('nav.aiLog.open').catch(console.error)}
          >
            {t('settings.viewLog')}
          </Button>
        </Row>
      </Group>

      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.aiNoticeTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('settings.aiNotice')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => setEnabled(true)}>
              {t('settings.aiTurnOn')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsPage>
  )
}

/**
 * A provider: Connect with a key, or the masked key with Test and Disconnect. On a phone, the key
 * and Connect take a line of their own, across the row.
 */
function ProviderRow({
  provider,
  connection,
  onChange,
}: {
  provider: ProviderId
  connection: Connection | null
  onChange: () => void
}) {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const name = providerNames[provider]
  const act = async (work: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await work()
      onChange()
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Row
      label={name}
      stacked={phone && !connection}
      description={
        connection
          ? t('settings.providerKey', { hint: connection.hint })
          : t('settings.providerNotConnected')
      }
    >
      {connection ? (
        <>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const { model, answer } = await bus.execute('ai.provider.test', { provider })
                toast(t('settings.testAnswer', { model, answer }))
              })
            }
          >
            {t('settings.test')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-red"
            disabled={busy}
            onClick={() => setDisconnecting(true)}
          >
            {t('settings.disconnect')}
          </Button>
        </>
      ) : (
        <form
          className={cn('flex items-center gap-2', phone && 'w-full')}
          onSubmit={(event) => {
            event.preventDefault()
            void act(async () => {
              await bus.execute('ai.provider.connect', { provider, key })
              setKey('')
              toast(t('settings.providerConnected', { provider: name }))
            })
          }}
        >
          <Input
            type="password"
            dir="ltr"
            autoComplete="off"
            aria-label={t('settings.apiKey', { provider: name })}
            placeholder={t('settings.apiKey', { provider: name })}
            className={phone ? 'h-8 flex-1' : 'h-8 w-56'}
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
          <Button size="sm" type="submit" disabled={busy || !key.trim()}>
            {t('settings.connect')}
          </Button>
        </form>
      )}
      <AlertDialog open={disconnecting} onOpenChange={setDisconnecting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.disconnectTitle', { provider: name })}</AlertDialogTitle>
            <AlertDialogDescription>{t('settings.disconnectBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red text-on-red hover:bg-red/90"
              onClick={() =>
                void act(() =>
                  bus.execute('ai.provider.disconnect', { provider }, { confirmed: true }),
                )
              }
            >
              {t('settings.disconnect')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Row>
  )
}

const ranges = [
  { days: 7, label: 'settings.logRange.week' },
  { days: 30, label: 'settings.logRange.month' },
  { days: 90, label: 'settings.logRange.quarter' },
  { days: null, label: 'settings.logRange.all' },
] as const

const featureLabels: Record<LoggedRequest['feature'], MessageKey> = {
  explain: 'settings.feature.explain',
  chat: 'settings.feature.chat',
  generation: 'settings.feature.generation',
  test: 'settings.feature.test',
}

/** The AI request log (08c): this device's requests, with their tokens, and a CSV export. */
export function AiLogSettings() {
  const t = useT()
  const format = useFormat()
  const { bus, exports } = useDevice()
  const phone = usePhone()
  const [range, setRange] = useState<string>('30')
  const days = range === 'all' ? null : Number(range)
  const requests = useAiQuery(() => bus.query('ai.request.list', { days }), days ?? 0)
  const usage = useAiQuery(() => bus.query('ai.usage.get', { days }), days ?? 0)
  const byDay = new Map<string, LoggedRequest[]>()
  for (const request of requests ?? []) {
    const day = format.date(request.at, { dateStyle: 'medium' })
    byDay.set(day, [...(byDay.get(day) ?? []), request])
  }
  const exportLog = async () => {
    try {
      await saveFile(exports, await bus.execute('ai.log.export'))
    } catch (error) {
      reportFailure(t, error)
    }
  }
  return (
    <SettingsPage title={t('settings.aiLog')} subtitle={t('settings.aiLogSubtitle')}>
      <div className="flex flex-wrap items-center gap-3">
        {!phone && (
          <button
            type="button"
            className="flex items-center gap-1 text-[13.5px] text-brand-text"
            onClick={() =>
              void bus.execute('nav.settings.open', { section: 'ai' }).catch(console.error)
            }
          >
            <ArrowLeft className="size-4 rtl:-scale-x-100" />
            {t('settings.ai')}
          </button>
        )}
        <div className="ms-auto flex items-center gap-2">
          <Segmented
            label={t('settings.aiLog')}
            value={range}
            onChange={setRange}
            options={ranges.map((r) => ({ value: String(r.days ?? 'all'), label: t(r.label) }))}
          />
          <Button size="sm" variant="outline" onClick={() => void exportLog()}>
            {t('settings.logExport')}
          </Button>
        </div>
      </div>
      {usage && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Figure label={t('settings.logRequests')} value={format.number(usage.requests)}>
            {t('settings.logProblems', { errors: usage.errors, stopped: usage.stopped })}
          </Figure>
          <Figure label={t('settings.logInput')} value={format.number(usage.input)} />
          <Figure label={t('settings.logOutput')} value={format.number(usage.output)} />
          <Figure label={t('settings.logCached')} value={format.number(usage.cached)} />
          <Figure label={t('settings.logCacheWrite')} value={format.number(usage.cacheWrite)} />
        </div>
      )}
      {requests && requests.length === 0 ? (
        <p className="text-[13.5px] text-ink-4">{t('settings.logEmpty')}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-[13px]">
            <thead className="text-[11.5px] text-ink-4 uppercase">
              <tr className="border-b border-line">
                <th className="px-4 py-2 text-start font-medium">{t('settings.logTime')}</th>
                <th className="px-2 py-2 text-start font-medium">{t('settings.logFeature')}</th>
                <th className="px-2 py-2 text-start font-medium">{t('settings.logContext')}</th>
                <th className="px-2 py-2 text-start font-medium">{t('settings.logModel')}</th>
                <th className="px-2 py-2 text-end font-medium">{t('settings.logIn')}</th>
                <th className="px-2 py-2 text-end font-medium">{t('settings.logCacheRead')}</th>
                <th className="px-2 py-2 text-end font-medium">{t('settings.logCacheWritten')}</th>
                <th className="px-4 py-2 text-end font-medium">{t('settings.logOut')}</th>
              </tr>
            </thead>
            {[...byDay].map(([day, list]) => (
              <tbody key={day}>
                <tr>
                  <td
                    colSpan={8}
                    className="bg-pane px-4 py-1.5 text-[12px] font-medium text-ink-3"
                  >
                    {day}
                  </td>
                </tr>
                {list.map((request) => (
                  <tr key={request.id} className="border-b border-line-soft last:border-b-0">
                    <td className="px-4 py-2 text-ink-3 tabular-nums">
                      {format.date(request.at, { timeStyle: 'short' })}
                    </td>
                    <td className="px-2 py-2">{t(featureLabels[request.feature])}</td>
                    <td className="max-w-[260px] truncate px-2 py-2" dir="auto">
                      {request.context}
                      {request.outcome !== 'done' && (
                        <span className="ms-2 rounded bg-pane px-1.5 py-0.5 text-[11px] text-ink-3 uppercase">
                          {t(
                            request.outcome === 'error'
                              ? 'settings.logError'
                              : 'settings.logStopped',
                          )}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-ink-3">{request.model}</td>
                    <td className="px-2 py-2 text-end tabular-nums">
                      {format.number(request.usage.input)}
                    </td>
                    <td className="px-2 py-2 text-end text-ink-3 tabular-nums">
                      {format.number(request.usage.cached)}
                    </td>
                    <td className="px-2 py-2 text-end text-ink-3 tabular-nums">
                      {format.number(request.usage.cacheWrite ?? 0)}
                    </td>
                    <td className="px-4 py-2 text-end tabular-nums">
                      {format.number(request.usage.output)}
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </SettingsPage>
  )
}

function Figure({ label, value, children }: { label: string; value: string; children?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl border border-line bg-surface px-4 py-3">
      <span className="text-[12px] text-ink-4">{label}</span>
      <span className="text-[20px] font-semibold tabular-nums">{value}</span>
      {children && <span className="text-[12px] text-ink-4">{children}</span>}
    </div>
  )
}
