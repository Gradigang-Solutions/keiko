import { useIntl } from 'react-intl'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

function midnight(ms: number): number {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

export function useFormat() {
  const intl = useIntl()
  const unit = (value: number, name: string, digits = 0) =>
    intl.formatNumber(value, {
      style: 'unit',
      unit: name,
      unitDisplay: 'narrow',
      maximumFractionDigits: digits,
    })
  const hoursAndMinutes = (minutes: number) => {
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    const parts = [
      ...(hours > 0 ? [intl.formatNumber(hours, { style: 'unit', unit: 'hour' })] : []),
      ...(rest > 0 || hours === 0
        ? [intl.formatNumber(rest, { style: 'unit', unit: 'minute' })]
        : []),
    ]
    return intl.formatList(parts, { type: 'unit', style: 'narrow' })
  }

  const percent = (share: number, digits = 0) =>
    intl.formatNumber(share, {
      style: 'percent',
      maximumFractionDigits: digits,
      minimumFractionDigits: digits,
    })

  return {
    /** Powers of 1,000. */
    bytes(bytes: number): string {
      const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const
      let i = 0
      while (bytes >= 1000 ** (i + 1) && i < units.length - 1) i++
      return unit(bytes / 1000 ** i, units[i]!, i >= 3 ? 1 : 0)
    },
    interval(days: number): string {
      const minutes = days * 24 * 60
      if (minutes < 60) return unit(Math.max(1, Math.round(minutes)), 'minute')
      if (days < 1) return unit(Math.round(minutes / 60), 'hour')
      if (days < 30) return unit(Math.round(days), 'day')
      if (days < 365) return unit(days / 30, 'month', 1)
      return unit(days / 365, 'year', 1)
    },
    wait(ms: number): string {
      if (ms >= DAY)
        return intl.formatNumber(Math.round(ms / DAY), {
          style: 'unit',
          unit: 'day',
          unitDisplay: 'long',
        })
      return hoursAndMinutes(Math.max(1, Math.ceil(ms / MINUTE)))
    },
    duration(ms: number): string {
      const minutes = Math.round(ms / MINUTE)
      return hoursAndMinutes(minutes < 100 * 60 ? minutes : Math.round(minutes / 60) * 60)
    },
    inDays(days: number): string {
      return intl.formatRelativeTime(days, 'day', { numeric: 'auto' })
    },
    daysAgo(at: number, now: number): string {
      const days = Math.round((midnight(now) - midnight(at)) / DAY)
      return intl.formatRelativeTime(-days, 'day', { numeric: 'auto' })
    },
    // Long style: the narrow one reads as a sign in some languages ("-441 j").
    ago(at: number, now: number): string {
      const minutes = Math.max(0, Math.round((now - at) / MINUTE))
      if (minutes === 0) return intl.formatRelativeTime(0, 'second', { numeric: 'auto' })
      if (minutes < 60) return intl.formatRelativeTime(-minutes, 'minute')
      if (minutes < 24 * 60) return intl.formatRelativeTime(-Math.round(minutes / 60), 'hour')
      return intl.formatRelativeTime(-Math.round(minutes / (24 * 60)), 'day')
    },
    percent,
    partOfWhole(share: number): string {
      if (share <= 0 || share >= 1) return percent(share)
      if (share < 0.0001) return `<${percent(0.0001, 2)}`
      if (share < 0.001) return percent(share, 2)
      if (share < 0.01) return percent(share, 1)
      return share > 0.99 ? percent(Math.floor(share * 1000) / 1000, 1) : percent(share)
    },
    number(value: number): string {
      return intl.formatNumber(value)
    },
    usd(value: number): string {
      return intl.formatNumber(value, {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: value < 1 ? 4 : 2,
      })
    },
    compact(value: number): string {
      return intl.formatNumber(value, { notation: 'compact', maximumFractionDigits: 1 })
    },
    date(ms: number, options: Intl.DateTimeFormatOptions): string {
      return intl.formatDate(ms, options)
    },
    day(day: string, options: Intl.DateTimeFormatOptions): string {
      const [y, m, d] = day.split('-').map(Number)
      return intl.formatDate(new Date(y!, m! - 1, d!), options)
    },
  }
}
