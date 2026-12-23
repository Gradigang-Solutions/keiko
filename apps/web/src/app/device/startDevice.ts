import type { UiService } from '@keiko/commands'
import type { RebuildProgress } from '@keiko/core'
import type { WebDevice } from '@/shared/lib/device'
import { receiveError } from '@/worker/errors'
import type { DeviceInfo, FromWorker, ToWorker } from '@/worker/messages'
import { deviceBus } from './deviceBus'
import { deviceProxies } from './deviceProxies'
import { endingReminders } from './endingReminders'
import { pageServices } from './pageServices'
import { sharedQueries } from './sharedQueries'
import { workerCalls } from './workerCalls'
import { workerEvents } from './workerEvents'

export async function startDevice(options: {
  ui: Omit<UiService, 'canGoBack'> & { canGoBack(): boolean }
  onHistory(listener: () => void): void
  onProgress: (progress: RebuildProgress) => void
}): Promise<WebDevice> {
  const worker = new Worker(new URL('../../worker/host.ts', import.meta.url), { type: 'module' })
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a Worker's postMessage takes no target origin
  const send = (message: ToWorker) => worker.postMessage(message)

  const calls = workerCalls(send)
  const { call } = calls
  const events = workerEvents()
  const queries = sharedQueries(call)
  const proxies = deviceProxies(call, events)
  const pageCall = pageServices(options.ui, proxies.files, send)

  let info: { resolve: (d: DeviceInfo) => void; reject: (e: Error) => void } | null = null
  const started = new Promise<DeviceInfo>((resolve, reject) => (info = { resolve, reject }))

  worker.addEventListener('message', (event: MessageEvent<FromWorker>) => {
    const message = event.data
    switch (message.type) {
      case 'startProgress':
        options.onProgress(message.progress)
        return
      case 'started':
        if (message.device) info!.resolve(message.device)
        else info!.reject(receiveError(message.error!))
        return
      case 'answer':
        calls.answered(message)
        return
      case 'progress':
        calls.progress(message.id, message.progress)
        return
      case 'changed':
        queries.clear()
        events.changed(message)
        return
      case 'event':
        events.event(message)
        return
      case 'pageCall':
        pageCall(message)
        return
    }
  })
  worker.addEventListener('error', (event) => info?.reject(new Error(event.message)))

  const pageState = () => send({ type: 'pageState', canGoBack: options.ui.canGoBack() })
  options.onHistory(pageState)
  pageState()
  // A phone reclaims a hidden tab's memory first: the worker drops its decoded rows.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') call(['releaseRows'], []).catch(console.error)
  })
  send({ type: 'start' })
  const { deviceId, library } = await started

  return endingReminders({
    bus: deviceBus(call, events),
    query: queries.query,
    async preview(id, params) {
      return (await call(['bus', 'preview'], [id, params])) as never
    },
    onChange: events.onChange,
    onAnswer: events.onAnswer,
    onSyncProgress: events.onSyncProgress,
    ...proxies,
    deviceId,
    library,
  })
}
