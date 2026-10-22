import type { WebDevice } from '@/lib/device/types'

const FIRST_RETRY_MS = 1000
const LONGEST_RETRY_MS = 30_000

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true },
    )
  })

/**
 * The server's events, open while sync runs live: each change it tells of calls `changed`.
 * Read with `fetch`, not `EventSource`, so a bearer token works for it too.
 */
export function createLiveChannel(
  device: WebDevice,
  signedIn: () => Promise<boolean>,
  changed: () => void,
) {
  const { bus } = device
  let channel: AbortController | null = null
  let started = false
  /** Only the latest `update` call acts. */
  let turns = 0

  async function update() {
    const turn = ++turns
    const settings = await bus.query('settings.get', { section: 'sync' })
    const wanted =
      started &&
      settings['sync.auto'] !== false &&
      settings['sync.live'] === true &&
      (await signedIn())
    if (turn !== turns) return
    if (wanted && !channel) channel = open()
    else if (!wanted && channel) close()
  }

  function close() {
    channel?.abort()
    channel = null
  }

  function open(): AbortController {
    const controller = new AbortController()
    const { signal } = controller
    void (async () => {
      let wait = FIRST_RETRY_MS
      while (!signal.aborted) {
        const opened = Date.now()
        try {
          const accountId = device.library.accountId
          const response = await fetch('/api/sync/events', {
            headers: accountId ? { 'x-keiko-account': accountId } : {},
            signal,
          })
          if (!response.ok || !response.body) throw new Error(`Events: ${response.status}`)
          changed()
          const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
          let buffer = ''
          for (;;) {
            const { value, done } = await reader.read()
            if (done) break
            buffer += value
            const messages = buffer.split('\n\n')
            buffer = messages.pop() ?? ''
            // A message with data is a change; comments (`: ping`) only keep the stream open.
            if (messages.some((message) => /^data:/m.test(message))) changed()
          }
        } catch {}
        if (signal.aborted) break
        // A connection that held as long as the longest wait was a good one: start over.
        if (Date.now() - opened >= LONGEST_RETRY_MS) wait = FIRST_RETRY_MS
        await pause(wait, signal)
        wait = Math.min(wait * 2, LONGEST_RETRY_MS)
      }
    })()
    return controller
  }

  return {
    update,
    get open() {
      return channel !== null
    },
    /** Opened again, as on coming back online. */
    reopen() {
      if (!channel) return
      close()
      void update()
    },
    start() {
      started = true
      void update()
    },
    stop() {
      started = false
      // An update under way doesn't open the channel after this.
      turns++
      close()
    },
  }
}

export type LiveChannel = ReturnType<typeof createLiveChannel>
