import type { Settings } from './settings.ts'

export interface Notice {
  text: string
}

const NOTICE = 'notice'
const CACHE_DAYS = 'cacheDays'
const DISK_WARNING = 'diskWarning'

const DEFAULT_CACHE_DAYS = 30
const DEFAULT_DISK_WARNING = 10

const NEVER = 'never'

export function createOperations(settings: Settings) {
  return {
    async notice(): Promise<Notice | null> {
      const stored = await settings.get(NOTICE)
      return typeof stored === 'string' && stored !== '' ? { text: stored } : null
    },

    setNotice: (text: string | null) => settings.set(NOTICE, text),

    async cacheDays(): Promise<number | null> {
      const stored = await settings.get(CACHE_DAYS)
      if (stored === NEVER) return null
      return typeof stored === 'number' && stored >= 1 ? stored : DEFAULT_CACHE_DAYS
    },

    setCacheDays: (days: number | null) => settings.set(CACHE_DAYS, days ?? NEVER),

    async diskWarning(): Promise<number> {
      const stored = await settings.get(DISK_WARNING)
      return typeof stored === 'number' && stored >= 1 && stored <= 50
        ? stored
        : DEFAULT_DISK_WARNING
    },

    setDiskWarning: (percent: number) => settings.set(DISK_WARNING, percent),
  }
}

export type Operations = ReturnType<typeof createOperations>
