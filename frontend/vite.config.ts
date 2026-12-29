import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Vite config tailored for Wails v3:
// - Tailwind CSS v4 runs through the official Vite plugin (zero PostCSS config).
// - Everything is bundled locally so LibraryOS runs 100% offline.
// - During `vite dev`, `/local/*` media routes proxy to the Go backend if run standalone.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Modern desktop webviews (WebKitGTK 6.0 / WebKit / WebView2) support top-level await & ES2022,
    // which pdfjs-dist v5 and foliate-js rely on.
    target: 'es2022',
  },
  server: {
    host: '127.0.0.1',
    port: 9245,
    strictPort: true,
  },
  // Prevent Vite from trying to pre-bundle foliate-js's native ESM subpaths and Web Workers.
  optimizeDeps: {
    exclude: ['foliate-js'],
  },
})
