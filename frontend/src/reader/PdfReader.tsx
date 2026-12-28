import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react'
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
// Import pdf.js worker via Vite's `?url` suffix so it is bundled locally
// inside frontend/dist with zero external CDN requests.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { Item, ReaderPrefs } from '../types/models'
import type { ReaderHandle } from './FoliateReader'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

interface PdfReaderProps {
  item: Item
  prefs: ReaderPrefs
  onProgress: (location: string, pct: number, pageCount?: number) => void
  onBackfillCover?: (base64DataUrl: string, ext: string) => void
  onError: (message: string) => void
}

/**
 * Offline PDF reader powered by `pdfjs-dist`.
 * Streams the PDF directly from Go's HTTP Range-enabled `/local/book/{id}` route,
 * supports zoom, page jump, dark-mode color inversion, and lazily generates a
 * cached cover thumbnail from page 1 if the item does not yet have one.
 */
export const PdfReader = forwardRef<ReaderHandle, PdfReaderProps>(
  function PdfReader({ item, prefs, onProgress, onBackfillCover, onError }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null)
    const [pageNum, setPageNum] = useState(() => {
      const parsed = Number.parseInt(item.progressLoc, 10)
      return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1
    })
    const [numPages, setNumPages] = useState(item.pageCount || 0)
    const [scale, setScale] = useState(1.25)
    const [loading, setLoading] = useState(true)

    const callbacksRef = useRef({ onProgress, onBackfillCover, onError })
    callbacksRef.current = { onProgress, onBackfillCover, onError }

    useImperativeHandle(ref, () => ({
      prev: () => setPageNum((p) => Math.max(1, p - 1)),
      next: () => setPageNum((p) => Math.min(numPages || p, p + 1)),
      goTo: (target: string) => {
        const parsed = Number.parseInt(target, 10)
        if (Number.isFinite(parsed) && parsed >= 1 && parsed <= numPages) {
          setPageNum(parsed)
        }
      },
    }))

    // Load PDF document once per item ID.
    useEffect(() => {
      let cancelled = false
      setLoading(true)

      const task = pdfjsLib.getDocument({
        url: `/local/book/${item.id}`,
        // Range requests keep large PDFs snappy without loading the entire file into RAM.
        disableAutoFetch: false,
      })

      task.promise
        .then(async (doc) => {
          if (cancelled) {
            await doc.destroy()
            return
          }
          pdfDocRef.current = doc
          setNumPages(doc.numPages)
          setPageNum((curr) => Math.min(Math.max(1, curr), doc.numPages))
          setLoading(false)

          // Lazily generate page-1 cover thumbnail if missing.
          if (!item.coverUrl && callbacksRef.current.onBackfillCover) {
            try {
              const firstPage = await doc.getPage(1)
              const vp = firstPage.getViewport({ scale: 0.7 })
              const offscreen = document.createElement('canvas')
              offscreen.width = Math.round(vp.width)
              offscreen.height = Math.round(vp.height)
              const ctx = offscreen.getContext('2d')
              if (ctx && !cancelled) {
                await firstPage.render({
                  canvas: offscreen,
                  canvasContext: ctx,
                  viewport: vp,
                }).promise
                const dataUrl = offscreen.toDataURL('image/jpeg', 0.82)
                if (!cancelled) {
                  callbacksRef.current.onBackfillCover?.(dataUrl, '.jpg')
                }
              }
            } catch {
              // Thumbnail generation is optional; never block reading.
            }
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setLoading(false)
            callbacksRef.current.onError(
              err instanceof Error ? err.message : 'Failed to load PDF',
            )
          }
        })

      return () => {
        cancelled = true
        void task.destroy()
        pdfDocRef.current = null
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [item.id])

    // Render the active page whenever pageNum, scale, or document changes.
    useEffect(() => {
      const doc = pdfDocRef.current
      const canvas = canvasRef.current
      if (!doc || !canvas) return

      let renderTask: pdfjsLib.RenderTask | null = null
      let cancelled = false

      const render = async () => {
        const page = await doc.getPage(pageNum)
        if (cancelled) return

        // Account for devicePixelRatio so text stays sharp on HiDPI displays.
        const dpr = window.devicePixelRatio || 1
        const viewport = page.getViewport({ scale })
        canvas.width = Math.floor(viewport.width * dpr)
        canvas.height = Math.floor(viewport.height * dpr)
        canvas.style.width = `${Math.floor(viewport.width)}px`
        canvas.style.height = `${Math.floor(viewport.height)}px`

        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

        renderTask = page.render({ canvas, canvasContext: ctx, viewport })
        await renderTask.promise

        if (!cancelled && doc.numPages > 0) {
          const pct = (pageNum / doc.numPages) * 100
          callbacksRef.current.onProgress(String(pageNum), pct, doc.numPages)
        }
      }

      render().catch(() => {
        // Cancelled render tasks throw RenderingCancelledException; safe to ignore.
      })

      return () => {
        cancelled = true
        renderTask?.cancel()
      }
    }, [pageNum, scale, numPages])

    const bgColor =
      prefs.theme === 'dark'
        ? '#0e141b'
        : prefs.theme === 'sepia'
          ? '#efe6d2'
          : '#e5e7eb'

    return (
      <div
        className="flex h-full flex-col"
        style={{ backgroundColor: bgColor }}
      >
        <div
          className="steam-scroll flex flex-1 items-start justify-center overflow-auto p-2 sm:p-6"
          onPointerUp={(ev) => {
            if (ev.pointerType !== 'touch') return
            const rect = ev.currentTarget.getBoundingClientRect()
            const x = ev.clientX - rect.left
            if (x < rect.width * 0.25) {
              setPageNum((p) => Math.max(1, p - 1))
            } else if (x > rect.width * 0.75) {
              setPageNum((p) => Math.min(numPages || p, p + 1))
            }
          }}
        >
          {loading ? (
            <div className="py-20 text-sm text-[#93a4b8]">Loading PDF...</div>
          ) : (
            <canvas
              ref={canvasRef}
              className="max-w-full rounded shadow-2xl transition-[filter]"
              style={
                prefs.theme === 'dark'
                  ? { filter: 'invert(0.88) hue-rotate(180deg)' }
                  : prefs.theme === 'sepia'
                    ? { filter: 'sepia(0.28) brightness(0.97)' }
                    : undefined
              }
            />
          )}
        </div>

        {/* Compact bottom PDF pagination & zoom bar */}
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-[#10161e]/95 px-2 py-2 text-xs text-[#cbd6e2] sm:gap-4 sm:px-4">
          <button
            disabled={pageNum <= 1}
            onClick={() => setPageNum((p) => Math.max(1, p - 1))}
            className="rounded p-1 hover:bg-white/10 disabled:opacity-35"
            title="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={Math.max(1, numPages)}
              value={pageNum}
              onChange={(e) => {
                const v = Number.parseInt(e.target.value, 10)
                if (Number.isFinite(v) && v >= 1 && v <= numPages) {
                  setPageNum(v)
                }
              }}
              className="w-14 rounded border border-white/15 bg-[#0e141b] px-2 py-0.5 text-center text-white"
            />
            <span className="text-[#93a4b8]">/ {numPages || '?'}</span>
          </div>

          <button
            disabled={pageNum >= numPages}
            onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
            className="rounded p-1 hover:bg-white/10 disabled:opacity-35"
            title="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-white/10" />

          <button
            onClick={() => setScale((s) => Math.max(0.6, +(s - 0.15).toFixed(2)))}
            className="rounded p-1 hover:bg-white/10"
            title="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="w-12 text-center font-mono">
            {Math.round(scale * 100)}%
          </span>
          <button
            onClick={() => setScale((s) => Math.min(3.0, +(s + 0.15).toFixed(2)))}
            className="rounded p-1 hover:bg-white/10"
            title="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
      </div>
    )
  },
)
