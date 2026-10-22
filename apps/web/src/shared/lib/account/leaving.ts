/** The active session may already be the next library's account's: nothing syncs. */
let leaving = false

export const leavingLibrary = () => leaving

export function setLeaving(value: boolean) {
  leaving = value
}

/** Set when a library was switched to offline: its account's session isn't the active one yet. */
export const SWITCHED_OFFLINE = 'keiko:switchedOffline'
