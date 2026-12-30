import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react'
import type { FoliateTocItem, FoliateViewElement } from 'foliate-js/view.js'
// Inline woff2 as data URIs so OpenDyslexic works inside foliate-js's isolated
// blob: iframes without CORS issues on WebKitGTK / WebView2 / Android.
import openDyslexic400 from '@fontsource/opendyslexic/files/opendyslexic-latin-400-normal.woff2?inline'
import openDyslexic400Italic from '@fontsource/opendyslexic/files/opendyslexic-latin-400-italic.woff2?inline'
import openDyslexic700 from '@fontsource/opendyslexic/files/opendyslexic-latin-700-normal.woff2?inline'
import openDyslexic700Italic from '@fontsource/opendyslexic/files/opendyslexic-latin-700-italic.woff2?inline'
import { basename } from '../lib/format'
import type { Item, ReaderPrefs } from '../types/models'
import { makeTarLoader } from './tarLoader'

export interface ReaderHandle {
  prev: () => void
  next: () => void
  goTo: (target: string) => void
}

interface FoliateReaderProps {
  item: Item
  prefs: ReaderPrefs
  onTocReady: (toc: FoliateTocItem[]) => void
  onProgress: (location: string, pct: number) => void
  onBackfillCover?: (base64DataUrl: string, ext: string) => void
  onError: (message: string) => void
}

interface ThemePalette {
  bg: string
  fg: string
  muted: string
  link: string
  surface: string
  border: string
}

const THEME_CSS: Record<ReaderPrefs['theme'], ThemePalette> = {
  dark: {
    bg: '#0e141b',
    fg: '#dce5ef',
    muted: '#9fb0c4',
    link: '#66c0f4',
    surface: 'rgba(255, 255, 255, 0.06)',
    border: 'rgba(220, 229, 239, 0.22)',
  },
  sepia: {
    bg: '#f4ecd8',
    fg: '#3b2f21',
    muted: '#6b5842',
    link: '#8c5319',
    surface: 'rgba(59, 47, 33, 0.06)',
    border: 'rgba(59, 47, 33, 0.22)',
  },
  light: {
    bg: '#fafafa',
    fg: '#1d242b',
    muted: '#52606d',
    link: '#1a6fb5',
    surface: 'rgba(29, 36, 43, 0.05)',
    border: 'rgba(29, 36, 43, 0.18)',
  },
}

/**
 * Generates CSS injected AFTER the EPUB's own stylesheets inside foliate-js's iframe.
 *
 * Why override child elements and not just `html, body`:
 * Many EPUBs (especially Project Gutenberg) hardcode dark text (`color: #000`) or
 * bright callout boxes (`background-color: #e6e6fa` on Transcriber's Notes). Without
 * overriding descendants, dark text disappears in dark mode and light boxes render
 * white text on a bright lavender/white background.
 */
function buildBookCSS(prefs: ReaderPrefs): string {
  const t = THEME_CSS[prefs.theme]
  const font =
    prefs.fontFamily === 'dyslexic'
      ? '"OpenDyslexic", system-ui, -apple-system, sans-serif'
      : prefs.fontFamily === 'serif'
        ? 'Georgia, "Liberation Serif", "Times New Roman", serif'
        : 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

  const dyslexicRules =
    prefs.fontFamily === 'dyslexic'
      ? `
    @font-face {
      font-family: "OpenDyslexic";
      font-style: normal;
      font-weight: 400;
      src: url("${openDyslexic400}") format("woff2");
    }
    @font-face {
      font-family: "OpenDyslexic";
      font-style: italic;
      font-weight: 400;
      src: url("${openDyslexic400Italic}") format("woff2");
    }
    @font-face {
      font-family: "OpenDyslexic";
      font-style: normal;
      font-weight: 700;
      src: url("${openDyslexic700}") format("woff2");
    }
    @font-face {
      font-family: "OpenDyslexic";
      font-style: italic;
      font-weight: 700;
      src: url("${openDyslexic700Italic}") format("woff2");
    }
    body *:not(code):not(pre):not(kbd):not(samp) {
      font-family: "OpenDyslexic", system-ui, sans-serif !important;
    }`
      : ''

  return `
    ${dyslexicRules}
    :root {
      color-scheme: ${prefs.theme === 'dark' ? 'dark' : 'light'};
      /* foliate-js caches the initial chapter background on #background; setting
         --theme-bg-color lets setStyles() repaint margins/gutters live on theme switches. */
      --theme-bg-color: ${t.bg};
    }
    html, body {
      background-color: ${t.bg} !important;
      color: ${t.fg} !important;
      font-family: ${font} !important;
      font-size: ${prefs.fontSize}px !important;
      line-height: ${prefs.lineHeight} !important;
    }

    /* Force readable foreground color & subtle borders on publisher-styled elements.
       Font-size is intentionally NOT overridden on descendants so heading/sup/small
       hierarchy stays intact. */
    body,
    body *:not(a):not(img):not(svg):not(path):not(rect):not(circle):not(polygon) {
      color: ${t.fg} !important;
      border-color: ${t.border} !important;
    }

    /* Strip hardcoded light/dark box backgrounds (e.g., Gutenberg note boxes)
       while preserving transparent layout and media elements. */
    body div,
    body section,
    body article,
    body aside,
    body main,
    body header,
    body footer,
    body nav,
    body p,
    body span,
    body table,
    body thead,
    body tbody,
    body tfoot,
    body tr,
    body td,
    body th,
    body ul,
    body ol,
    body li,
    body dl,
    body dt,
    body dd,
    body figure,
    body figcaption,
    body fieldset,
    body h1,
    body h2,
    body h3,
    body h4,
    body h5,
    body h6 {
      background-color: transparent !important;
      box-shadow: none !important;
      text-shadow: none !important;
    }

    /* Give intentional callout containers subtle, theme-matched surfaces. */
    body blockquote,
    body .transnote,
    body .tnote,
    body .note,
    body .sidebar,
    body aside,
    body pre {
      background-color: ${t.surface} !important;
      border-radius: 6px;
    }

    body code,
    body kbd {
      background-color: ${t.surface} !important;
    }

    body mark {
      background-color: ${prefs.theme === 'dark' ? 'rgba(250, 204, 21, 0.28)' : 'rgba(250, 204, 21, 0.45)'} !important;
      color: ${t.fg} !important;
    }

    body hr {
      border-color: ${t.border} !important;
      background-color: ${t.border} !important;
    }

    body a,
    body a:link,
    body a:visited,
    body a * {
      color: ${t.link} !important;
    }

    body figcaption,
    body .caption {
      color: ${t.muted} !important;
    }

    /* Ensure images never clip past column edges. */
    body img,
    body svg {
      max-width: 100% !important;
      height: auto;
    }

    /* Keep superscript footnotes clean without inflating line height. */
    body sup,
    body sub {
      line-height: 0;
    }
  `
}

/**
 * Built-in reader powered by `foliate-js` (<foliate-view> custom element).
 * Supports EPUB, MOBI, AZW/AZW3/KF8 (DRM-free), FB2/FB2.ZIP, and CBZ comics.
 */
export const FoliateReader = forwardRef<ReaderHandle, FoliateReaderProps>(
  function FoliateReader(
    { item, prefs, onTocReady, onProgress, onBackfillCover, onError },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null)
    const viewRef = useRef<FoliateViewElement | null>(null)
    const [loading, setLoading] = useState(true)

    // Keep latest callbacks in refs so we never re-open the book on minor re-renders.
    const callbacksRef = useRef({ onTocReady, onProgress, onBackfillCover, onError })
    callbacksRef.current = { onTocReady, onProgress, onBackfillCover, onError }

    useImperativeHandle(ref, () => ({
      prev: () => {
        void viewRef.current?.prev()
      },
      next: () => {
        void viewRef.current?.next()
      },
      goTo: (target: string) => {
        void viewRef.current?.goTo(target)
      },
    }))

    // Mount and open the book once per item ID.
    useEffect(() => {
      let cancelled = false
      let view: FoliateViewElement | null = null

      const mount = async () => {
        setLoading(true)
        try {
          // Dynamically import foliate-js so it registers the <foliate-view> custom element.
          await import('foliate-js/view.js')

          if (cancelled || !containerRef.current) return

          const fmt = item.format.toLowerCase()
          const fileName = basename(item.filePath) || `${item.id}.${fmt}`

          // Prepare the book input without downloading whole `.cbr` archives into WebView RAM.
          let file: File | null = null
          if (fmt !== 'cbr') {
            // Fetch the file from Go's Range-capable `/local/book/{id}` middleware and wrap it
            // in a File with the real extension so foliate-js selects the right parser (CBZ/FB2/EPUB/MOBI).
            const resp = await fetch(`/local/book/${item.id}`)
            if (!resp.ok) {
              throw new Error(`Could not load file (HTTP ${resp.status})`)
            }
            const blob = await resp.blob()
            file = new File([blob], fileName, {
              type: item.mimeType || blob.type,
            })
          }

          if (cancelled || !containerRef.current) return

          view = document.createElement('foliate-view') as FoliateViewElement
          view.style.display = 'block'
          view.style.width = '100%'
          view.style.height = '100%'
          containerRef.current.innerHTML = ''
          containerRef.current.appendChild(view)
          viewRef.current = view

          // Listen for page/chapter relocation events to report reading progress.
          view.addEventListener('relocate', (ev: Event) => {
            const detail = (ev as CustomEvent<{ cfi?: string; fraction?: number }>).detail
            if (!detail) return
            const pct = Math.max(0, Math.min(100, (detail.fraction ?? 0) * 100))
            const loc = detail.cfi ?? String(detail.fraction ?? 0)
            callbacksRef.current.onProgress(loc, pct)
          })

          // Forward keyboard shortcuts from inside each chapter's iframe back to the reader.
          // Clicking anywhere on the book text moves focus into the iframe, which prevents
          // keydown events from bubbling up to the parent window listeners in ReaderShell/App.
          const boundDocs = new WeakSet<Document>()
          view.addEventListener('load', (ev: Event) => {
            const doc = (ev as CustomEvent<{ doc?: Document }>).detail?.doc
            if (!doc || boundDocs.has(doc)) return
            boundDocs.add(doc)

            doc.addEventListener('keydown', (keyEv: KeyboardEvent) => {
              if (keyEv.key === 'ArrowLeft') {
                keyEv.preventDefault()
                void view?.prev()
              } else if (keyEv.key === 'ArrowRight') {
                keyEv.preventDefault()
                void view?.next()
              } else if (keyEv.key === 'Escape' || keyEv.key === 'F11') {
                keyEv.preventDefault()
                window.dispatchEvent(
                  new KeyboardEvent('keydown', { key: keyEv.key, bubbles: true }),
                )
              }
            })

            // Touch tap-to-turn zones for phones/tablets (left 25% = prev, right 25% = next).
            doc.addEventListener('pointerup', (ptrEv: PointerEvent) => {
              if (ptrEv.pointerType !== 'touch') return
              const target = ptrEv.target as HTMLElement | null
              if (target?.closest('a, button, input, select, textarea, summary')) return
              const sel = doc.getSelection()
              if (sel && sel.toString().length > 0) return
              const width = doc.defaultView?.innerWidth || window.innerWidth
              if (!width) return
              if (ptrEv.clientX < width * 0.25) {
                void view?.prev()
              } else if (ptrEv.clientX > width * 0.75) {
                void view?.next()
              }
            })
          })

          // Stream `.cbr` (RAR or misnamed ZIP) pages lazily from Go so large comics never need JS/WASM decoding.
          if (fmt === 'cbr') {
            const pagesRes = await fetch(`/local/comic/${item.id}/pages`)
            if (!pagesRes.ok) {
              const detail = (await pagesRes.text()).trim()
              throw new Error(
                detail || `Could not list CBR pages (HTTP ${pagesRes.status})`,
              )
            }
            const pages: Array<{ name: string; size: number }> = await pagesRes.json()
            if (cancelled) return

            const { makeComicBook } = await import('foliate-js/comic-book.js')
            const sizeByName = new Map(pages.map((p) => [p.name, p.size]))
            const loader = {
              entries: pages.map((p) => ({ filename: p.name })),
              loadBlob: async (name: string) => {
                const pageRes = await fetch(
                  `/local/comic/${item.id}/page/${encodeURIComponent(name)}`,
                )
                if (!pageRes.ok) {
                  const detail = (await pageRes.text()).trim()
                  throw new Error(
                    detail || `Could not load page "${name}" (HTTP ${pageRes.status})`,
                  )
                }
                return pageRes.blob()
              },
              getSize: (name: string) => sizeByName.get(name) ?? 0,
              getComment: async () => '',
            }
            const virtualFile = new File([], fileName, { type: item.mimeType })
            const book = await makeComicBook(loader, virtualFile)
            await view.open(book)
          } else if (fmt === 'cbt' && file) {
            // Open `.cbt` archives via our lightweight TAR loader + foliate-js's comic-book engine.
            const { makeComicBook } = await import('foliate-js/comic-book.js')
            const loader = await makeTarLoader(file)
            const book = await makeComicBook(loader, file)
            await view.open(book)
          } else if (file) {
            await view.open(file)
          }
          if (cancelled) return

          // Apply initial styling before first render.
          view.renderer?.setStyles?.(buildBookCSS(prefs))

          // Jump back to the saved CFI/location if one exists.
          await view.init({
            lastLocation: item.progressLoc || undefined,
            showTextStart: !item.progressLoc,
          })

          if (cancelled) return

          callbacksRef.current.onTocReady(view.book?.toc ?? [])

          // If Go couldn't extract a cover (common for MOBI/AZW3/FB2), ask foliate-js
          // for the cover blob and upload it once to the local covers cache.
          if (!item.coverUrl && view.book?.getCover && callbacksRef.current.onBackfillCover) {
            try {
              const coverBlob = await view.book.getCover()
              if (coverBlob && coverBlob.size > 0 && !cancelled) {
                const reader = new FileReader()
                reader.onloadend = () => {
                  if (typeof reader.result === 'string' && !cancelled) {
                    const ext = coverBlob.type.includes('png')
                      ? '.png'
                      : coverBlob.type.includes('webp')
                        ? '.webp'
                        : '.jpg'
                    callbacksRef.current.onBackfillCover?.(reader.result, ext)
                  }
                }
                reader.readAsDataURL(coverBlob)
              }
            } catch {
              // Cover backfill is strictly best-effort; never interrupt reading.
            }
          }

          setLoading(false)
        } catch (err) {
          if (!cancelled) {
            setLoading(false)
            callbacksRef.current.onError(
              err instanceof Error ? err.message : 'Unable to open this book format',
            )
          }
        }
      }

      void mount()

      return () => {
        cancelled = true
        try {
          view?.close()
        } catch {
          // Ignore teardown errors if the element never finished opening.
        }
        viewRef.current = null
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [item.id])

    // Re-apply CSS live whenever the user adjusts font, line-height, or theme.
    useEffect(() => {
      viewRef.current?.renderer?.setStyles?.(buildBookCSS(prefs))
    }, [prefs])

    return (
      <div
        className="relative h-full w-full"
        style={{ backgroundColor: THEME_CSS[prefs.theme].bg }}
      >
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center text-sm text-[#93a4b8]">
            Opening {item.format.toUpperCase()}...
          </div>
        )}
        <div ref={containerRef} className="h-full w-full" />
      </div>
    )
  },
)
