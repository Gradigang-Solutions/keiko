// oxlint-disable import/no-unassigned-import -- fonts and styles are imported for their effect
import './fonts'
import '@keiko/ui-web/globals.css'
import '@keiko/markdown/styles.css'
import './review/card.css'
import './doc/doc.css'
import './appearance.css'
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
