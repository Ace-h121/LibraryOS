import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Bundle OpenDyslexic locally so the reader stays 100% offline.
import '@fontsource/opendyslexic/latin.css'
import '@fontsource/opendyslexic/latin-italic.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
