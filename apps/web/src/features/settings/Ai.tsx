import { settingSpecs, type QueryMap } from '@keiko/commands'
import {
  modelOf,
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
import { ArrowLeft, ArrowUpRight, ChevronRight, Lock, Plug } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { saveFile } from '@/lib/files'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useQuery, settingDefault } from '@/lib/read'
import { Choice } from './Preferences'
import { Group, SettingsPage, useSetting } from './rows'
import { Row, Segmented } from '@/components/SettingRow'
import { Field, numberOf } from '@/components/StudyField'
import { Spend } from './Spend'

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
/**
 * Above the assistant's settings: an app connected through MCP (Claude) works with the user's own
 * subscription, no API key, so the assistant here can stay off. Its address when it can be read
 * (signed in, online), and the way to Connected apps.
 */
function McpInstead() {
  const t = useT()
  const { bus } = useDevice()
  const account = useQuery('account.get', undefined)
  const signedIn = Boolean(account?.userId)
  const [endpoint, setEndpoint] = useState<string | null>(null)
  useEffect(() => {
    if (!signedIn) return
    bus
      .query('connection.list')
      .then((listed) => setEndpoint(listed.endpoint))
      .catch(() => {})
  }, [bus, signedIn])
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-brand/30 bg-brand-soft px-5 py-4">
      <div className="flex gap-3">
        <Plug aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-text" />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-[14px] font-semibold text-ink-1">{t('settings.mcpInstead')}</h2>
          <p className="text-[13px] text-ink-2">{t('settings.mcpInsteadBody')}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 ps-7">
        {endpoint && (
          <code
            dir="ltr"
            className="min-w-0 truncate rounded-lg border border-line-soft bg-surface px-2.5 py-1.5 font-mono text-[12.5px] select-all"
          >
            {endpoint}
          </code>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            void bus.execute('nav.settings.open', { section: 'connectedApps' }).catch(console.error)
          }
        >
          {t('settings.connectedApps')}
          <ChevronRight className="rtl:-scale-x-100" />
        </Button>
      </div>
    </section>
  )
}

export function AiSettings() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const [enabled, setEnabled] = useSetting('ai.enabled')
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
    <SettingsPage title={t('settings.ai')}>
      <McpInstead />
      <Group title={t('settings.aiFeatures')}>
        <Row
          label={t('settings.aiFeatures')}
          description={t('settings.aiFeaturesBody')}
          htmlFor="ai-enabled"
        >
          <Switch
            id="ai-enabled"
            checked={enabled ?? settingDefault('ai.enabled')}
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
        <Row label={t('settings.stepLimit')} description={t('settings.stepLimitBody')}>
          {steps !== undefined && (
            <Field
              value={String(steps)}
              parse={numberOf(settingSpecs['ai.stepLimit'].schema)}
              onCommit={(value) => setSteps(value as number)}
              suffix={t('settings.steps')}
            />
          )}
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

/** A model as the log names it: its short name (`Haiku 5.5`), its id when Keiko no longer offers it. */
const modelName = (id: string) => modelOf(id)?.short ?? modelOf(id)?.name ?? id

/** A request as the log lists it, with why it missed the cache. */
type RequestRow = QueryMap['ai.request.group.list']['result']['groups'][number]['requests'][number]

/** How many chats the request log shows a page. */
const LOG_PAGE = 20

/**
 * The AI request log (08c): this device's requests by chat, the latest first and a page at a
 * time, each chat opening to its requests; their tokens; a CSV export of them all.
 */
export function AiLogSettings() {
  const t = useT()
  const format = useFormat()
  const { bus, exports } = useDevice()
  const phone = usePhone()
  const [range, setRange] = useState<string>('30')
  const days = range === 'all' ? null : Number(range)
  const [page, setPage] = useState(0)
  useEffect(() => setPage(0), [range])
  const log = useAiQuery(
    () => bus.query('ai.request.group.list', { days, offset: page * LOG_PAGE, limit: LOG_PAGE }),
    `${days ?? 'all'}:${page}`,
  )
  const usage = useAiQuery(() => bus.query('ai.usage.get', { days }), days ?? 0)
  // The share of input read from the provider's cache (output is never cached).
  const hit = ({ input, cached }: { input: number; cached: number }) =>
    input > 0 ? format.percent(cached / input) : '—'
  // Why a request couldn't read what the one before it in its chat left in the cache.
  const cacheNote = (note: NonNullable<RequestRow['cacheNote']>) => {
    switch (note.part) {
      case 'tools':
        return t('settings.logCacheTools')
      case 'instructions':
        return t('settings.logCacheInstructions')
      case 'settings':
        return t('settings.logCacheSettings')
      case 'message':
        return t('settings.logCacheMessage', { n: note.index + 1 })
      case 'expired':
        return t('settings.logCacheExpired', { minutes: note.minutes })
    }
  }
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const toggle = (key: string) =>
    setOpen((was) => {
      const next = new Set(was)
      if (!next.delete(key)) next.add(key)
      return next
    })
  const exportLog = async () => {
    try {
      await saveFile(exports, await bus.execute('ai.log.export'))
    } catch (error) {
      reportFailure(t, error)
    }
  }
  return (
    <SettingsPage title={t('settings.aiLog')} wide>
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
        <Totals
          cells={[
            {
              label: t('settings.logRequests'),
              value: format.number(usage.requests),
              detail: t('settings.logProblems', { errors: usage.errors, stopped: usage.stopped }),
            },
            { label: t('settings.logInput'), value: format.number(usage.input) },
            { label: t('settings.logOutput'), value: format.number(usage.output) },
            {
              label: t('settings.logCacheHitRate'),
              value: hit(usage),
              detail: t('settings.logCacheDetail', {
                read: format.number(usage.cached),
                written: format.number(usage.cacheWrite),
              }),
            },
          ]}
        />
      )}
      {usage && usage.requests > 0 && <Spend cost={usage.cost} asOf={usage.pricesAsOf} />}
      {log && log.total === 0 ? (
        <p className="text-[13.5px] text-ink-4">{t('settings.logEmpty')}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-[13px]">
            <thead className="text-[11.5px] text-ink-4 uppercase">
              <tr className="border-b border-line">
                <th className="whitespace-nowrap px-4 py-2 text-start font-medium">
                  {t('settings.logTime')}
                </th>
                <th className="whitespace-nowrap px-2 py-2 text-start font-medium max-2xl:hidden">
                  {t('settings.logFeature')}
                </th>
                <th className="whitespace-nowrap px-2 py-2 text-start font-medium">
                  {t('settings.logContext')}
                </th>
                <th className="whitespace-nowrap px-2 py-2 text-start font-medium">
                  {t('settings.logModel')}
                </th>
                <th className="whitespace-nowrap px-2 py-2 text-end font-medium">
                  {t('settings.logIn')}
                </th>
                <th className="whitespace-nowrap px-2 py-2 text-end font-medium">
                  {t('settings.logCacheRead')}
                </th>
                <th className="whitespace-nowrap px-2 py-2 text-end font-medium">
                  {t('settings.logCacheWritten')}
                </th>
                <th className="whitespace-nowrap px-2 py-2 text-end font-medium">
                  {t('settings.logCacheHit')}
                </th>
                <th className="whitespace-nowrap px-2 py-2 text-end font-medium">
                  {t('settings.logOut')}
                </th>
                <th className="whitespace-nowrap px-4 py-2 text-end font-medium">
                  {t('settings.logCost')}
                </th>
              </tr>
            </thead>
            {log?.groups.map((group) => {
              const shown = open.has(group.key)
              return (
                <tbody key={group.key} className="border-b border-line-soft last:border-b-0">
                  <tr className="hover:bg-pane/50">
                    <td className="px-4 py-2 whitespace-nowrap text-ink-3 tabular-nums">
                      {format.date(group.at, {
                        month: 'numeric',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap max-2xl:hidden">
                      {t(featureLabels[group.feature])}
                    </td>
                    <td className="max-w-[360px] px-2 py-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <button
                          type="button"
                          aria-expanded={shown}
                          aria-label={t('settings.logShowRequests')}
                          className="flex min-w-0 items-center gap-1.5 text-start"
                          onClick={() => toggle(group.key)}
                        >
                          <ChevronRight
                            className={cn(
                              'size-3.5 shrink-0 text-ink-4 transition-transform rtl:-scale-x-100',
                              shown && 'rotate-90 rtl:rotate-90',
                            )}
                          />
                          <span dir="auto" className="truncate">
                            {group.context}
                          </span>
                          <span className="shrink-0 rounded bg-pane px-1.5 text-[11.5px] text-ink-3 tabular-nums">
                            {format.number(group.requests.length)}
                          </span>
                        </button>
                        {(group.errors > 0 || group.stopped > 0) && (
                          <span className="shrink-0 text-[11.5px] text-ink-4">
                            {t('settings.logProblems', {
                              errors: group.errors,
                              stopped: group.stopped,
                            })}
                          </span>
                        )}
                        {group.opens && group.chatId && (
                          <button
                            type="button"
                            aria-label={t('settings.logOpenChat')}
                            title={t('settings.logOpenChat')}
                            className="shrink-0 text-brand-text"
                            onClick={() =>
                              void bus
                                .execute('nav.ai.open', { chatId: group.chatId! })
                                .catch(console.error)
                            }
                          >
                            <ArrowUpRight className="size-3.5 rtl:-scale-x-100" />
                          </button>
                        )}
                      </span>
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap text-ink-3" title={group.model}>
                      {modelName(group.model)}
                    </td>
                    <td className="px-2 py-2 text-end tabular-nums">
                      {format.number(group.usage.input)}
                    </td>
                    <td className="px-2 py-2 text-end text-ink-3 tabular-nums">
                      {format.number(group.usage.cached)}
                    </td>
                    <td className="px-2 py-2 text-end text-ink-3 tabular-nums">
                      {format.number(group.usage.cacheWrite)}
                    </td>
                    <td className="px-2 py-2 text-end text-ink-3 tabular-nums">
                      {hit(group.usage)}
                    </td>
                    <td className="px-2 py-2 text-end tabular-nums">
                      {format.number(group.usage.output)}
                    </td>
                    <td className="px-4 py-2 text-end tabular-nums">{format.usd(group.cost)}</td>
                  </tr>
                  {shown &&
                    group.requests.map((request) => (
                      <tr key={request.id} className="bg-pane/40 text-ink-2">
                        <td className="py-1.5 ps-8 pe-2 whitespace-nowrap text-ink-3 tabular-nums">
                          {format.date(request.at, { timeStyle: 'medium' })}
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap max-2xl:hidden">
                          {t(featureLabels[request.feature])}
                        </td>
                        <td className="px-2 py-1.5 text-ink-3">
                          {request.task && (
                            <code dir="ltr" className="font-mono text-[11.5px]">
                              {request.task}
                            </code>
                          )}
                          {request.outcome !== 'done' && (
                            <span
                              className="ms-2 rounded bg-pane px-1.5 py-0.5 text-[11px] text-ink-3 uppercase"
                              title={request.error}
                            >
                              {t(
                                request.outcome === 'error'
                                  ? 'settings.logError'
                                  : 'settings.logStopped',
                              )}
                            </span>
                          )}
                          {request.cacheNote && (
                            <span
                              className="ms-2 text-[12px] text-amber"
                              title={JSON.stringify(request.fingerprint)}
                            >
                              {cacheNote(request.cacheNote)}
                            </span>
                          )}
                        </td>
                        <td
                          className="px-2 py-1.5 whitespace-nowrap text-ink-3"
                          title={request.model}
                        >
                          {modelName(request.model)}
                        </td>
                        <td className="px-2 py-1.5 text-end tabular-nums">
                          {format.number(request.usage.input)}
                        </td>
                        <td className="px-2 py-1.5 text-end text-ink-3 tabular-nums">
                          {format.number(request.usage.cached)}
                        </td>
                        <td className="px-2 py-1.5 text-end text-ink-3 tabular-nums">
                          {format.number(request.usage.cacheWrite ?? 0)}
                        </td>
                        <td className="px-2 py-1.5 text-end text-ink-3 tabular-nums">
                          {hit(request.usage)}
                        </td>
                        <td className="px-2 py-1.5 text-end tabular-nums">
                          {format.number(request.usage.output)}
                        </td>
                        <td className="px-4 py-1.5 text-end text-ink-3 tabular-nums">
                          {request.cost === null ? '—' : format.usd(request.cost)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              )
            })}
          </table>
        </div>
      )}
      {log && log.total > LOG_PAGE && (
        <div className="flex items-center justify-end gap-3 text-[13px] text-ink-3">
          <span className="tabular-nums">
            {t('settings.logPage', {
              from: format.number(log.offset + 1),
              to: format.number(log.offset + log.groups.length),
              total: format.number(log.total),
            })}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            {t('settings.logNewer')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={log.offset + log.groups.length >= log.total}
            onClick={() => setPage(page + 1)}
          >
            {t('settings.logOlder')}
          </Button>
        </div>
      )}
    </SettingsPage>
  )
}

/** The range's totals as one strip of cells, as a topic's stats are (04 §5). */
function Totals({ cells }: { cells: { label: string; value: string; detail?: string }[] }) {
  return (
    <div className="flex flex-wrap rounded-xl border border-line bg-surface">
      {cells.map((cell) => (
        <div
          key={cell.label}
          className="flex min-w-[150px] flex-[1_1_150px] flex-col gap-1 border-e border-line-soft px-4 py-3.5 last:border-e-0"
        >
          <span className="text-[12.5px] text-ink-3">{cell.label}</span>
          <span className="text-[22px] font-semibold tracking-[-0.01em] tabular-nums">
            {cell.value}
          </span>
          {cell.detail && <span className="text-[12px] text-ink-4">{cell.detail}</span>}
        </div>
      ))}
    </div>
  )
}
