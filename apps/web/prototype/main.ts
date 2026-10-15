// The prototype's page (storage.md §15, step 5): runs the worker and times review taps from
// here, as the app's page will (a message to the worker, the command, the answer back).
const out = document.querySelector('#out')!
const log = (line: string) => (out.textContent += `\n${line}`)
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })

let answer: ((value: unknown) => void) | null = null
worker.addEventListener('message', (event: MessageEvent<{ log?: string; reply?: unknown }>) => {
  if (event.data.log) log(event.data.log)
  if ('reply' in event.data) answer?.(event.data.reply)
})
const ask = (message: object) =>
  new Promise((resolve) => {
    answer = resolve
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a Worker's postMessage takes no target origin
    worker.postMessage(message)
  })

const median = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!

document.querySelector('#run')!.addEventListener('click', async () => {
  out.textContent = `${navigator.userAgent}`
  const file = (document.querySelector('#apkg') as HTMLInputElement).files?.[0] ?? null
  // `?memory`: SQLite in memory, to tell the storage's cost from the rest; `?dexie`: today's store.
  const memory = location.search.includes('dexie') ? 'dexie' : location.search.includes('memory')
  await ask({ type: 'setup', file, memory })
  const reveals: number[] = []
  const grades: number[] = []
  for (let i = 0; i < 20; i++) {
    let t = performance.now()
    await ask({ type: 'reveal' })
    reveals.push(performance.now() - t)
    t = performance.now()
    await ask({ type: 'grade' })
    grades.push(performance.now() - t)
  }
  log(
    `review tap, from the page (median of 20): reveal ${median(reveals).toFixed(0)} ms, grade ${median(grades).toFixed(0)} ms`,
  )
  await ask({ type: 'rest' })
  log('done')
})
