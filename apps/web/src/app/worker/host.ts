/// <reference lib="webworker" />
import type { Call, ToWorker } from './protocol/messages'
import { sendError } from './protocol/errors'
import { openWorkerDevice } from './openWorkerDevice'
import { answered, post, setCanGoBack } from './pageCalls'

let started: Awaited<ReturnType<typeof openWorkerDevice>> | null = null
const early: Call[] = []

addEventListener('message', (event: MessageEvent<ToWorker>) => {
  const message = event.data
  switch (message.type) {
    case 'start':
      openWorkerDevice()
        .then((device) => {
          started = device
          post({ type: 'started', device: device.info })
          for (const call of early.splice(0)) void device.run(call)
        })
        .catch((error: unknown) => post({ type: 'started', error: sendError(error) }))
      return
    case 'call':
      if (started) void started.run(message)
      else early.push(message)
      return
    case 'abort':
      started?.abort(message.id)
      return
    case 'pageAnswer':
      answered(message)
      return
    case 'pageState':
      setCanGoBack(message.canGoBack)
      return
  }
})
