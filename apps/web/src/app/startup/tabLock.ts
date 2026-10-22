export class OpenElsewhere extends Error {
  override name = 'OpenElsewhere'
}

const takeover = 'keiko:takeover'

// One tab at a time (a Web Lock): a rebase in one tab would otherwise race another tab's changes,
// which its sync lock can't see.
export function holdTab(): Promise<boolean> {
  const locks = (navigator as { locks?: LockManager }).locks
  if (!locks) return Promise.resolve(true)
  const steal = sessionStorage.getItem(takeover) === '1'
  sessionStorage.removeItem(takeover)
  return new Promise((resolve) => {
    let held = false
    locks
      .request('keiko:app', steal ? { steal: true } : { ifAvailable: true }, (lock) => {
        if (!lock) return resolve(false)
        held = true
        resolve(true)
        // Held until the page goes, or another tab takes it.
        return new Promise<void>(() => {})
      })
      .catch(() => {
        // Taken over by another tab: reload, to find Keiko open there. Refused outright (some
        // embedded contexts): run without the lock, as where there are no Web Locks at all.
        if (held) location.reload()
        else resolve(true)
      })
  })
}

export function takeOver() {
  sessionStorage.setItem(takeover, '1')
  location.reload()
}
