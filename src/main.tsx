import React from 'react'
import { createRoot } from 'react-dom/client'
import { languageReady } from '@/i18n'
import AppRoot from '@/entry/AppRoot'
// Let Vite resolve each package's font and image URLs before Tailwind
// processes the project stylesheet.
import 'leaflet/dist/leaflet.css'
import 'katex/dist/katex.css'
import '@/index.css'
import '@/styles/interface.css'
import '@/styles/telegram-fonts.css'
import '@/styles/telegram-foundation.css'
import '@/styles/telegram-panels.css'

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Root element #root was not found')
}

// Keep the server's localized document visible until the UI can use its language.
void languageReady.then(() => {
  createRoot(rootElement).render(
    <React.StrictMode>
      <AppRoot />
    </React.StrictMode>
  )
})
