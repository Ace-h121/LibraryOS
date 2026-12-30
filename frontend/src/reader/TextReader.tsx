import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { Item, ReaderPrefs } from '../types/models'
import type { ReaderHandle } from './FoliateReader'

interface TextReaderProps {
  item: Item
  prefs: ReaderPrefs
  onProgress: (location: string, pct: number) => void
  onError: (message: string) => void
}

const THEME_STYLES: Record<ReaderPrefs['theme'], { bg: string; fg: string }> = {
  dark: { bg: '#0e141b', fg: '#dce5ef' },
  sepia: { bg: '#f4ecd8', fg: '#3b2f21' },
  light: { bg: '#fafafa', fg: '#1d242b' },
}

/**
 * Lightweight offline reader for plain text (.txt), Markdown (.md), and HTML (.html).
 * HTML and rendered Markdown are always sanitized with DOMPurify before injection.
 * Reading progress is tracked as scroll fraction (0..1).
 */
export const TextReader = forwardRef<ReaderHandle, TextReaderProps>(
  function TextReader({ item, prefs, onProgress, onError }, ref) {
    const scrollerRef = useRef<HTMLDivElement>(null)
    const [loading, setLoading] = useState(true)
    const [plainText, setPlainText] = useState('')
    const [safeHtml, setSafeHtml] = useState('')
    const restoredRef = useRef(false)

    useImperativeHandle(ref, () => ({
      prev: () =>
        scrollerRef.current?.scrollBy({
          top: -scrollerRef.current.clientHeight * 0.85,
          behavior: 'smooth',
        }),
      next: () =>
        scrollerRef.current?.scrollBy({
          top: scrollerRef.current.clientHeight * 0.85,
          behavior: 'smooth',
        }),
      goTo: (target: string) => {
        const el = scrollerRef.current
        const frac = Number.parseFloat(target)
        if (el && Number.isFinite(frac)) {
          el.scrollTop = Math.max(0, Math.min(1, frac)) * (el.scrollHeight - el.clientHeight)
        }
      },
    }))

    useEffect(() => {
      let cancelled = false
      restoredRef.current = false
      setLoading(true)

      fetch(`/local/book/${item.id}`)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          return res.text()
        })
        .then(async (raw) => {
          if (cancelled) return
          if (item.format === 'md') {
            const parsed = await marked.parse(raw)
            setSafeHtml(DOMPurify.sanitize(parsed))
            setPlainText('')
          } else if (item.format === 'html') {
            setSafeHtml(DOMPurify.sanitize(raw))
            setPlainText('')
          } else {
            setPlainText(raw)
            setSafeHtml('')
          }
          setLoading(false)
        })
        .catch((err) => {
          if (!cancelled) {
            setLoading(false)
            onError(err instanceof Error ? err.message : 'Failed to read file')
          }
        })

      return () => {
        cancelled = true
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [item.id, item.format])

    // Restore saved scroll offset once content is painted.
    useEffect(() => {
      if (loading || restoredRef.current || !scrollerRef.current) return
      restoredRef.current = true
      const frac = Number.parseFloat(item.progressLoc)
      if (Number.isFinite(frac) && frac > 0) {
        const el = scrollerRef.current
        requestAnimationFrame(() => {
          el.scrollTop = Math.min(1, frac) * Math.max(0, el.scrollHeight - el.clientHeight)
        })
      }
    }, [loading, item.progressLoc])

    const handleScroll = () => {
      const el = scrollerRef.current
      if (!el) return
      const max = el.scrollHeight - el.clientHeight
      const frac = max > 0 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 1
      onProgress(frac.toFixed(4), frac * 100)
    }

    const theme = THEME_STYLES[prefs.theme]
    const fontFamily =
      prefs.fontFamily === 'dyslexic'
        ? '"OpenDyslexic", system-ui, sans-serif'
        : prefs.fontFamily === 'serif'
          ? 'Georgia, "Liberation Serif", serif'
          : 'system-ui, -apple-system, sans-serif'

    return (
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="steam-scroll h-full w-full overflow-y-auto px-6 py-10"
        style={{ backgroundColor: theme.bg, color: theme.fg }}
      >
        {loading ? (
          <p className="py-20 text-center text-sm opacity-60">Loading...</p>
        ) : plainText ? (
          <pre
            className="mx-auto max-w-3xl whitespace-pre-wrap break-words"
            style={{
              fontFamily,
              fontSize: `${prefs.fontSize}px`,
              lineHeight: prefs.lineHeight,
            }}
          >
            {plainText}
          </pre>
        ) : (
          <article
            className="mx-auto max-w-3xl space-y-4 leading-relaxed [&_*:not(a):not(code):not(pre):not(mark)]:!bg-transparent [&_*:not(a)]:!text-inherit [&_a]:text-[#66c0f4] [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-current/30 [&_blockquote]:pl-4 [&_code]:rounded [&_code]:bg-black/20 [&_code]:px-1 [&_h1]:text-3xl [&_h1]:font-bold [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:text-xl [&_h3]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-black/25 [&_pre]:p-4"
            style={{
              fontFamily,
              fontSize: `${prefs.fontSize}px`,
              lineHeight: prefs.lineHeight,
            }}
            dangerouslySetInnerHTML={{ __html: safeHtml }}
          />
        )}
      </div>
    )
  },
)
