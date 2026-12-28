# @keiko/markdown

## 0.2.2

No changes in this release.

## 0.2.1

### Patch Changes

- `renderHtml` and `renderMarkdown` return `SafeHtml`, a string type only they produce
- Update Better Auth to 1.7.32, parse5 to 8.1.1 and es-toolkit to 1.54.0.

## 0.2.0

### Minor Changes

- The write tools' answers tell what is wrong with the cards; `card_preview` returns signed links to `/preview`, a page of the web app that opens no library and reads its cards from `POST /mcp/preview`
- `fieldToHtml` gives a Markdown field of one paragraph without its `<p>`

## 0.2.0-rc.0

### Minor Changes

- The write tools' answers tell what is wrong with the cards; `card_preview` returns signed links to `/preview`, a page of the web app that opens no library and reads its cards from `POST /mcp/preview`
- `fieldToHtml` gives a Markdown field of one paragraph without its `<p>`

## 0.1.2

No changes in this release.

## 0.1.2-rc.0

No changes in this release.

## 0.1.1

### Patch Changes

- Update zod to 4.6.7, KaTeX to 0.18 and Vite to 8.4, and force patched zod, KaTeX and glob in dependencies, clearing pnpm audit.
