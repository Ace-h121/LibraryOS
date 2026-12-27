import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

/**
 * Load Wails v3's full runtime bridge served dynamically at `/wails/runtime.js`
 * before mounting React.
 *
 * Why we check `window.wails?.Call?.ByName` instead of just `!window.wails`:
 * Wails v3's `inline_event_shim.js` pre-creates `window.wails = { Events: ... }`
 * before page scripts run. Checking only `!window.wails` would skip importing
 * the full HTTP runtime and leave `Call.ByName` undefined.
 *
 * Using `@vite-ignore` with a typed variable prevents both TypeScript and Vite
 * from attempting to resolve this backend-served module at build time.
 */
async function bootstrap() {
  if (!window.wails?.Call?.ByName) {
    try {
      const runtimeUrl: string = '/wails/runtime.js'
      const mod = await import(/* @vite-ignore */ runtimeUrl)
      // Guarantee `window.wails` carries Call/Events even if module init order differs.
      if (!window.wails?.Call?.ByName && mod?.Call) {
        window.wails = { ...window.wails, ...mod }
      }
    } catch (err) {
      // Allow standalone browser previews to render gracefully while surfacing diagnostics.
      console.warn('Could not load Wails runtime from /wails/runtime.js:', err)
    }
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void bootstrap()
