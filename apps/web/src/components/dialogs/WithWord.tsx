import type { ReactNode } from 'react'

/** An invisible separator standing in for the word in a message. */
export const WORD_MARK = '\u2063'

/** The word stays English in every language, so it's set apart to not be read past. */
export function WithWord({ text, word }: { text: string; word: string }): ReactNode {
  const [before, after = ''] = text.split(WORD_MARK)
  return (
    <>
      {before}
      <code
        dir="ltr"
        className="rounded bg-pane px-1.5 py-0.5 font-mono text-[0.92em] font-medium text-ink-1"
      >
        {word}
      </code>
      {after}
    </>
  )
}
