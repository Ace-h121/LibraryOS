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
  if (!window.wails?.Call?.ByName && !window.__libraryosWails?.Call?.ByName) {
    try {
      const runtimeUrl: string = '/wails/runtime.js'
      const mod = await import(/* @vite-ignore */ runtimeUrl)
      if (mod?.Call) {
        // Store the module separately so we never overwrite Android's Java
        // @JavascriptInterface host object on `window.wails` (which carries
        // `invoke` / `invokeAsync` as non-enumerable native methods).
        window.__libraryosWails = mod
        const hasNativeAndroidBridge = typeof window.wails?.invokeAsync === 'function'
        if (!hasNativeAndroidBridge && !window.wails?.Call?.ByName) {
          window.wails = { ...window.wails, ...mod }
        }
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
