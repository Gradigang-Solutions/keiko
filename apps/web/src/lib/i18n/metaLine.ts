/** A line of facts about an item, the missing ones left out. */
export const metaLine = (parts: readonly (string | null | false | undefined)[]): string =>
  parts.filter(Boolean).join(' · ')
