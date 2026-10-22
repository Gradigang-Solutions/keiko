export const metaLine = (parts: readonly (string | null | false | undefined)[]): string =>
  parts.filter(Boolean).join(' · ')
