import postcss from 'prettier/plugins/postcss'
import { format } from 'prettier/standalone'

/** A note type's styling formatted (Prettier's CSS), indented with tabs as the editor types them. */
export function formatCss(css: string): Promise<string> {
  return format(css, { parser: 'css', plugins: [postcss], useTabs: true })
}
