/** A Markdown text's first line as plain words, for a one-line summary under a title. */
export const firstPlainLine = (markdown: string): string =>
  (markdown.split('\n').find((line) => line.trim()) ?? '')
    .replace(/[#>*_`$~]|\[(.*?)\]\(.*?\)/g, (_match, label?: string) => label ?? '')
    .trim()
