import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  List,
  Minus,
  Plus,
  Type,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FoliateTocItem } from 'foliate-js/view.js'
import { isAudioFormat } from '../lib/format'
import type { Item, ReaderPrefs, ReaderTheme } from '../types/models'
import { AudioReader } from './AudioReader'
import { FoliateReader, type ReaderHandle } from './FoliateReader'
import { PdfReader } from './PdfReader'
import { TextReader } from './TextReader'

interface ReaderShellProps {
  item: Item
  prefs: ReaderPrefs
  onUpdatePrefs: (next: ReaderPrefs) => void
  onSaveProgress: (location: string, pct: number, pageCount?: number) => void
  onBackfillCover: (base64DataUrl: string, ext: string) => void
  onOpenExternally: () => void
  onClose: () => void
}

const FOLIATE_FORMATS = new Set(['epub', 'mobi', 'azw', 'azw3', 'kf8', 'fb2', 'cbz', 'cbt', 'cbr'])
const TEXT_FORMATS = new Set(['txt', 'md', 'html'])

/**
 * Fullscreen built-in reader chrome shared across all supported formats.
 * Handles:
 * - Keyboard navigation (Esc closes, Left/Right turn pages)
 * - Debounced progress saving (every 1.2s and immediately on close)
 * - Table of Contents drawer (for EPUB/MOBI/FB2)
 * - Font size, font family, and Dark/Sepia/Light theme controls
 * - Graceful fallback prompt with "Open Externally" on DRM/corrupt files
 */
export function ReaderShell({
  item,
  prefs,
  onUpdatePrefs,
  onSaveProgress,
  onBackfillCover,
  onOpenExternally,
  onClose,
}: ReaderShellProps) {
  const readerRef = useRef<ReaderHandle>(null)
  const [toc, setToc] = useState<FoliateTocItem[]>([])
  const [showToc, setShowToc] = useState(false)
  const [showTypography, setShowTypography] = useState(false)
  const [progressPct, setProgressPct] = useState(item.progressPct)
  const [error, setError] = useState('')

  // Debounce progress writes so fast scrolling or rapid page flipping doesn't hammer SQLite.
  const pendingProgressRef = useRef<{ loc: string; pct: number; pageCount?: number } | null>(null)
  const timerRef = useRef<number | null>(null)

  const flushProgress = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const pending = pendingProgressRef.current
    if (pending) {
      pendingProgressRef.current = null
      onSaveProgress(pending.loc, pending.pct, pending.pageCount)
    }
  }, [onSaveProgress])

  const handleProgress = useCallback(
    (loc: string, pct: number, pageCount?: number) => {
      setProgressPct(pct)
      pendingProgressRef.current = { loc, pct, pageCount }
      if (timerRef.current === null) {
        timerRef.current = window.setTimeout(() => {
          flushProgress()
        }, 1200)
      }
    },
    [flushProgress],
  )

  const handleClose = useCallback(() => {
    flushProgress()
    onClose()
  }, [flushProgress, onClose])

  // Keyboard shortcuts inside the fullscreen reader.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return
      }
      if (e.key === 'Escape') {
        if (showToc || showTypography) {
          setShowToc(false)
          setShowTypography(false)
        } else {
          handleClose()
        }
      } else if (e.key === 'ArrowLeft') {
        readerRef.current?.prev()
      } else if (e.key === 'ArrowRight') {
        readerRef.current?.next()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      flushProgress()
    }
  }, [handleClose, flushProgress, showToc, showTypography])

  const fmt = item.format.toLowerCase()
  const isFoliate = FOLIATE_FORMATS.has(fmt)
  const isPdf = fmt === 'pdf'
  const isText = TEXT_FORMATS.has(fmt)
  const isAudio = isAudioFormat(fmt)

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#0e141b]"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {/* Top reader toolbar */}
      <header className="relative z-20 flex h-12 shrink-0 items-center justify-between border-b border-white/10 bg-[#10161e]/95 px-2.5 backdrop-blur-md sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            onClick={handleClose}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#cbd6e2] transition hover:bg-white/10 hover:text-white"
            title="Close Reader (Esc)"
          >
            <X className="h-4 w-4" />
            <span>Close</span>
          </button>

          {toc.length > 0 && (
            <button
              onClick={() => {
                setShowToc((v) => !v)
                setShowTypography(false)
              }}
              className={`rounded-lg p-1.5 transition ${
                showToc
                  ? 'bg-[#213245] text-[#66c0f4]'
                  : 'text-[#93a4b8] hover:bg-white/10 hover:text-white'
              }`}
              title="Table of Contents"
            >
              <List className="h-4 w-4" />
            </button>
          )}

          <div className="ml-2 min-w-0">
            <p className="truncate text-sm font-medium text-white">
              {item.title}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden text-xs font-medium text-[#93a4b8] sm:inline">
            {Math.round(progressPct)}%
          </span>

          {!isAudio && (
            <button
              onClick={() => {
                setShowTypography((v) => !v)
                setShowToc(false)
              }}
              className={`rounded-lg p-1.5 transition ${
                showTypography
                  ? 'bg-[#213245] text-[#66c0f4]'
                  : 'text-[#93a4b8] hover:bg-white/10 hover:text-white'
              }`}
              title="Appearance & Font"
            >
              <Type className="h-4 w-4" />
            </button>
          )}

          <button
            onClick={onOpenExternally}
            className="rounded-lg p-1.5 text-[#93a4b8] transition hover:bg-white/10 hover:text-white"
            title="Open Externally"
          >
            <ExternalLink className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main reader surface */}
      <div className="relative flex-1 overflow-hidden">
        {error ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <div className="max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#141c26] p-8">
              <h2 className="text-lg font-semibold text-white">
                Couldn't open in built-in reader
              </h2>
              <p className="text-xs leading-relaxed text-[#93a4b8]">
                {error}. DRM-protected or unusual files can still be launched with
                your system's default reader.
              </p>
              <div className="flex justify-center gap-3 pt-2">
                <button
                  onClick={handleClose}
                  className="rounded-lg border border-white/12 px-4 py-2 text-xs text-[#cbd6e2] hover:bg-white/8"
                >
                  Back to Library
                </button>
                <button
                  onClick={onOpenExternally}
                  className="flex items-center gap-1.5 rounded-lg bg-[#1a9fff] px-4 py-2 text-xs font-medium text-white hover:bg-[#38aeff]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Externally
                </button>
              </div>
            </div>
          </div>
        ) : isFoliate ? (
          <FoliateReader
            ref={readerRef}
            item={item}
            prefs={prefs}
            onTocReady={setToc}
            onProgress={handleProgress}
            onBackfillCover={onBackfillCover}
            onError={setError}
          />
        ) : isPdf ? (
          <PdfReader
            ref={readerRef}
            item={item}
            prefs={prefs}
            onProgress={handleProgress}
            onBackfillCover={onBackfillCover}
            onError={setError}
          />
        ) : isText ? (
          <TextReader
            ref={readerRef}
            item={item}
            prefs={prefs}
            onProgress={handleProgress}
            onError={setError}
          />
        ) : isAudio ? (
          <AudioReader
            ref={readerRef}
            item={item}
            onTocReady={setToc}
            onProgress={handleProgress}
            onError={setError}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-[#93a4b8]">
            Format .{item.format} opens externally.
          </div>
        )}

        {/* Clickable edge page-turn buttons for reflowable books */}
        {!error && isFoliate && (
          <>
            <button
              onClick={() => readerRef.current?.prev()}
              className="absolute inset-y-12 left-2 z-10 flex w-10 items-center justify-center rounded-xl text-white/20 transition hover:bg-black/25 hover:text-white/90"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-7 w-7" />
            </button>
            <button
              onClick={() => readerRef.current?.next()}
              className="absolute inset-y-12 right-2 z-10 flex w-10 items-center justify-center rounded-xl text-white/20 transition hover:bg-black/25 hover:text-white/90"
              aria-label="Next page"
            >
              <ChevronRight className="h-7 w-7" />
            </button>
          </>
        )}

        {/* Table of Contents slide-out drawer */}
        {showToc && (
          <aside className="steam-scroll absolute inset-y-0 left-0 z-30 w-72 overflow-y-auto border-r border-white/10 bg-[#121923]/98 p-4 shadow-2xl">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#93a4b8]">
              Table of Contents
            </h3>
            <TocList
              items={toc}
              onSelect={(href) => {
                readerRef.current?.goTo(href)
                setShowToc(false)
              }}
            />
          </aside>
        )}

        {/* Typography & theme popover */}
        {showTypography && (
          <div className="absolute top-2 right-3 z-30 w-64 space-y-4 rounded-xl border border-white/12 bg-[#141c26]/98 p-4 shadow-2xl">
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#93a4b8]">
                Theme
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {(['dark', 'sepia', 'light'] as ReaderTheme[]).map((t) => (
                  <button
                    key={t}
                    onClick={() => onUpdatePrefs({ ...prefs, theme: t })}
                    className={`rounded-lg border py-1.5 text-xs font-medium capitalize transition ${
                      prefs.theme === t
                        ? 'border-[#66c0f4] bg-[#66c0f4]/20 text-white'
                        : 'border-white/10 bg-[#0e141b] text-[#93a4b8] hover:text-white'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {!isPdf && (
              <>
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#93a4b8]">
                    Font Size
                  </p>
                  <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0e141b] p-1">
                    <button
                      onClick={() =>
                        onUpdatePrefs({
                          ...prefs,
                          fontSize: Math.max(12, prefs.fontSize - 1),
                        })
                      }
                      className="rounded p-1.5 text-[#cbd6e2] hover:bg-white/10"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="text-xs font-semibold text-white">
                      {prefs.fontSize}px
                    </span>
                    <button
                      onClick={() =>
                        onUpdatePrefs({
                          ...prefs,
                          fontSize: Math.min(34, prefs.fontSize + 1),
                        })
                      }
                      className="rounded p-1.5 text-[#cbd6e2] hover:bg-white/10"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#93a4b8]">
                    Font Family
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['serif', 'sans', 'dyslexic'] as const).map((ff) => (
                      <button
                        key={ff}
                        onClick={() =>
                          onUpdatePrefs({ ...prefs, fontFamily: ff })
                        }
                        style={
                          ff === 'dyslexic'
                            ? { fontFamily: '"OpenDyslexic", system-ui, sans-serif' }
                            : undefined
                        }
                        className={`rounded-lg border py-1.5 text-xs font-medium transition ${
                          prefs.fontFamily === ff
                            ? 'border-[#66c0f4] bg-[#66c0f4]/20 text-white'
                            : 'border-white/10 bg-[#0e141b] text-[#93a4b8] hover:text-white'
                        }`}
                      >
                        {ff === 'serif' ? 'Serif' : ff === 'sans' ? 'Sans' : 'Dyslexic'}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function TocList({
  items,
  onSelect,
  depth = 0,
}: {
  items: FoliateTocItem[]
  onSelect: (href: string) => void
  depth?: number
}) {
  return (
    <ul className="space-y-0.5">
      {items.map((entry, idx) => (
        <li key={`${entry.href}-${idx}`}>
          <button
            onClick={() => onSelect(entry.href)}
            style={{ paddingLeft: `${8 + depth * 12}px` }}
            className="w-full rounded-md py-1.5 pr-2 text-left text-xs text-[#cbd6e2] transition hover:bg-white/8 hover:text-white"
          >
            {entry.label}
          </button>
          {entry.subitems && entry.subitems.length > 0 && (
            <TocList
              items={entry.subitems}
              onSelect={onSelect}
              depth={depth + 1}
            />
          )}
        </li>
      ))}
    </ul>
  )
}
