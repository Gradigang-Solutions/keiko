// oxlint-disable import/no-unassigned-import -- fonts and styles are imported for their effect
import './theme/fonts'
import '@keiko/ui-web/globals.css'
import '@keiko/markdown/styles.css'
import './components/card.css'
import './features/material/doc.css'
import './components/feedback/shimmer.css'
import './theme/appearance.css'
import './theme/series.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { applySystemTheme } from './theme/theme'

applySystemTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
