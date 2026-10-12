// oxlint-disable import/no-unassigned-import -- fonts and styles are imported for their effect
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '@fontsource-variable/newsreader'
import '@fontsource/noto-serif-jp/600.css'
import '@keiko/ui-web/globals.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { applySystemTheme } from './theme'

applySystemTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
