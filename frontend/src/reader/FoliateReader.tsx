import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react'
import type { FoliateTocItem, FoliateViewElement } from 'foliate-js/view.js'
import { basename } from '../lib/format'
import type { Item, ReaderPrefs } from '../types/models'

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

const THEME_CSS: Record<ReaderPrefs['theme'], { bg: string; fg: string; link: string }> = {
  dark: { bg: '#0e141b', fg: '#dce5ef', link: '#66c0f4' },
  sepia: { bg: '#f4ecd8', fg: '#3b2f21', link: '#8c5319' },
  light: { bg: '#fafafa', fg: '#1d242b', link: '#1a6fb5' },
}

/**
 * Generates CSS injected into foliate-js's isolated book iframe so typography
 * and color theme match the user's reader preferences across EPUB/MOBI/AZW3/FB2.
 */
function buildBookCSS(prefs: ReaderPrefs): string {
  const t = THEME_CSS[prefs.theme]
  const font =
    prefs.fontFamily === 'serif'
      ? 'Georgia, "Liberation Serif", "Times New Roman", serif'
      : 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

  return `
    :root {
      color-scheme: ${prefs.theme === 'dark' ? 'dark' : 'light'};
    }
    html, body {
      background: ${t.bg} !important;
      color: ${t.fg} !important;
      font-family: ${font} !important;
      font-size: ${prefs.fontSize}px !important;
      line-height: ${prefs.lineHeight} !important;
    }
    a, a:link, a:visited {
      color: ${t.link} !important;
    }
    img {
      max-width: 100%;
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

          // Fetch the file from Go's Range-capable `/local/book/{id}` middleware and wrap it
          // in a File with the real extension so foliate-js selects the right parser (CBZ/FB2/EPUB/MOBI).
          const resp = await fetch(`/local/book/${item.id}`)
          if (!resp.ok) {
            throw new Error(`Could not load file (HTTP ${resp.status})`)
          }
          const blob = await resp.blob()
          const fileName = basename(item.filePath) || `${item.id}.${item.format}`
          const file = new File([blob], fileName, {
            type: item.mimeType || blob.type,
          })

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

          await view.open(file)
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
