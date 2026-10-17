import babel from 'prettier/plugins/babel'
import estree from 'prettier/plugins/estree'
import html from 'prettier/plugins/html'
import postcss from 'prettier/plugins/postcss'
import { format } from 'prettier/standalone'

/** Anki's template tags: `{{Field}}`, `{{#Field}}`, `{{text:Field}}`… */
const tag = /\{\{[^{}]*\}\}/g

/**
 * A note type's template (HTML in Anki's template language) or styling (CSS) formatted by
 * Prettier, indented with tabs as the editor types them; a template's `<style>` and `<script>`
 * too, where they parse. Each `{{…}}` stands in as one word while Prettier works, so it's never
 * split across lines (`{{RTK Number}}` would no longer name its field), and comes back as written.
 */
export async function formatCode(code: string, language: 'html' | 'css'): Promise<string> {
  const tags: string[] = []
  // A word the code can't already hold: it names the run's own marker.
  const marker = `keiko${Math.random().toString(36).slice(2, 8)}x`
  const shielded = code.replace(tag, (found) => `${marker}${tags.push(found) - 1}x`)
  const formatted = await format(shielded, {
    parser: language,
    plugins: [html, postcss, babel, estree],
    useTabs: true,
  })
  return formatted.replace(new RegExp(`${marker}(\\d+)x`, 'g'), (_, i: string) => tags[Number(i)]!)
}
