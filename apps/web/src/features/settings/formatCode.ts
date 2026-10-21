import babel from 'prettier/plugins/babel'
import estree from 'prettier/plugins/estree'
import html from 'prettier/plugins/html'
import postcss from 'prettier/plugins/postcss'
import { format } from 'prettier/standalone'

const tag = /\{\{[^{}]*\}\}/g

/** Each `{{…}}` stands in as one word while Prettier works, so it's never split. */
export async function formatCode(code: string, language: 'html' | 'css'): Promise<string> {
  const tags: string[] = []
  // A word the code can't already hold.
  const marker = `keiko${Math.random().toString(36).slice(2, 8)}x`
  const shielded = code.replace(tag, (found) => `${marker}${tags.push(found) - 1}x`)
  const formatted = await format(shielded, {
    parser: language,
    plugins: [html, postcss, babel, estree],
    useTabs: true,
  })
  return formatted.replace(new RegExp(`${marker}(\\d+)x`, 'g'), (_, i: string) => tags[Number(i)]!)
}
