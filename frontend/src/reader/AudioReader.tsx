import {
  Headphones,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { FoliateTocItem } from 'foliate-js/view.js'
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import * as LibraryService from '../../bindings/libraryos/internal/library/service.js'
import { formatBadgeClass, formatDuration, placeholderGradient } from '../lib/format'
import type { Item } from '../types/models'
import type { ReaderHandle } from './FoliateReader'

export interface AudioChapter {
  index: number
  title: string
  startSec: number
  endSec: number
}

interface AudioReaderProps {
  item: Item
  onTocReady?: (toc: FoliateTocItem[]) => void
  onProgress: (location: string, pct: number) => void
  onError: (message: string) => void
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2]
const SLEEP_OPTIONS_MIN = [0, 15, 30, 45, 60]
const RATE_STORAGE_KEY = 'libraryos.audio.rate'
const VOLUME_STORAGE_KEY = 'libraryos.audio.volume'

function readStoredNumber(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = window.localStorage.getItem(key)
    const parsed = raw !== null ? Number.parseFloat(raw) : Number.NaN
    if (Number.isFinite(parsed) && parsed >= min && parsed <= max) return parsed
  } catch {
    // Ignore storage failures in restricted webviews.
  }
  return fallback
}

function writeStoredNumber(key: string, value: number): void {
  try {
    window.localStorage.setItem(key, String(value))
  } catch {
    // Ignore storage failures in restricted webviews.
  }
}

function fallbackAudioMime(format: string): string {
  switch (format.toLowerCase()) {
    case 'mp3':
      return 'audio/mpeg'
    case 'm4a':
    case 'm4b':
      return 'audio/mp4'
    default:
      return 'audio/mpeg'
  }
}

/**
 * Offline audiobook player streaming from `/local/book/{id}` via HTTP Range requests,
 * with automatic Blob URL fallback for WebViews (e.g., WebKitGTK 6.0) whose GStreamer
 * pipeline rejects custom `wails://` URI schemes on `<audio>`.
 * Chapters load from `GET /local/audio/{id}/chapters` when available.
 */
export const AudioReader = forwardRef<ReaderHandle, AudioReaderProps>(
  function AudioReader({ item, onTocReady, onProgress, onError }, ref) {
    const audioRef = useRef<HTMLAudioElement>(null)
    const restoredRef = useRef(false)
    const lastReportRef = useRef(0)
    const blobFallbackAttemptedRef = useRef(false)
    const blobUrlRef = useRef<string | null>(null)
    const abortRef = useRef<AbortController | null>(null)
    const pendingSeekRef = useRef<number | null>(null)

    const [mediaBaseUrl, setMediaBaseUrl] = useState<string | null>(null)
    const [audioSrc, setAudioSrc] = useState('')
    const [buffering, setBuffering] = useState(false)
    const [statusMessage, setStatusMessage] = useState('')
    const [playing, setPlaying] = useState(false)
    const [currentTime, setCurrentTime] = useState(0)
    const [duration, setDuration] = useState(0)
    const [showRemaining, setShowRemaining] = useState(true)
    const [chapters, setChapters] = useState<AudioChapter[]>([])
    const [playbackRate, setPlaybackRate] = useState(() =>
      readStoredNumber(RATE_STORAGE_KEY, 1, 0.5, 3),
    )
    const [volume, setVolume] = useState(() =>
      readStoredNumber(VOLUME_STORAGE_KEY, 1, 0, 1),
    )
    const [muted, setMuted] = useState(false)
    const [sleepSecondsLeft, setSleepSecondsLeft] = useState<number | null>(null)
    const [showSleepMenu, setShowSleepMenu] = useState(false)

    const reportProgress = useCallback(
      (time: number, dur: number, force = false) => {
        if (!Number.isFinite(dur) || dur <= 0) return
        const now = Date.now()
        if (!force && now - lastReportRef.current < 900) return
        lastReportRef.current = now
        const clamped = Math.max(0, Math.min(dur, time))
        const pct = Math.max(0, Math.min(100, (clamped / dur) * 100))
        onProgress(clamped.toFixed(1), pct)
      },
      [onProgress],
    )

    const syncDuration = useCallback(() => {
      const el = audioRef.current
      if (!el) return 0
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0
      if (dur > 0) setDuration(dur)
      return dur
    }, [])

    const seekTo = useCallback(
      (targetSeconds: number) => {
        const el = audioRef.current
        if (!el || !Number.isFinite(targetSeconds)) return
        const dur = syncDuration()
        const clamped = dur > 0 ? Math.max(0, Math.min(dur, targetSeconds)) : Math.max(0, targetSeconds)
        pendingSeekRef.current = null
        el.muted = muted
        try {
          el.currentTime = clamped
          setCurrentTime(clamped)
          if (dur > 0) reportProgress(clamped, dur, true)
        } catch {
          // If metadata isn't ready yet (e.g., mid-switch), apply as soon as playback starts.
          pendingSeekRef.current = clamped
        }
      },
      [syncDuration, reportProgress, muted],
    )

    const skipBy = useCallback(
      (deltaSeconds: number) => {
        const el = audioRef.current
        if (!el) return
        seekTo(el.currentTime + deltaSeconds)
      },
      [seekTo],
    )

    const togglePlay = useCallback(() => {
      const el = audioRef.current
      if (!el || buffering) return
      setStatusMessage('')
      if (el.paused) {
        if (el.readyState === HTMLMediaElement.HAVE_NOTHING) {
          el.load()
        }
        el.play()
          .then(() => {
            setPlaying(true)
          })
          .catch((err) => {
            setPlaying(false)
            setStatusMessage(
              err instanceof Error
                ? `Playback failed: ${err.message}`
                : 'Playback failed to start',
            )
          })
      } else {
        el.pause()
        setPlaying(false)
      }
    }, [buffering])

    useImperativeHandle(ref, () => ({
      prev: () => skipBy(-15),
      next: () => skipBy(30),
      goTo: (target: string) => {
        const secs = Number.parseFloat(target)
        if (Number.isFinite(secs)) seekTo(secs)
      },
    }))

    // Determine active chapter index from current playback time.
    const currentChapterIdx = useMemo(() => {
      if (chapters.length === 0) return -1
      let active = 0
      for (let i = 0; i < chapters.length; i++) {
        if (currentTime + 0.25 >= chapters[i].startSec) {
          active = i
        } else {
          break
        }
      }
      return active
    }, [chapters, currentTime])

    const currentChapter = currentChapterIdx >= 0 ? chapters[currentChapterIdx] : null

    const goToChapter = useCallback(
      (index: number) => {
        if (index < 0 || index >= chapters.length) return
        seekTo(chapters[index].startSec)
      },
      [chapters, seekTo],
    )

    const prevChapter = useCallback(() => {
      if (currentChapterIdx < 0) return
      const ch = chapters[currentChapterIdx]
      // If more than 3s into the chapter, restart it; otherwise jump to previous chapter.
      if (currentTime - ch.startSec > 3 || currentChapterIdx === 0) {
        goToChapter(currentChapterIdx)
      } else {
        goToChapter(currentChapterIdx - 1)
      }
    }, [chapters, currentChapterIdx, currentTime, goToChapter])

    const nextChapter = useCallback(() => {
      if (currentChapterIdx < 0 || currentChapterIdx >= chapters.length - 1) return
      goToChapter(currentChapterIdx + 1)
    }, [chapters.length, currentChapterIdx, goToChapter])

    // Apply stored playback rate and volume whenever they change.
    useEffect(() => {
      const el = audioRef.current
      if (!el) return
      el.playbackRate = playbackRate
      writeStoredNumber(RATE_STORAGE_KEY, playbackRate)
    }, [playbackRate])

    useEffect(() => {
      const el = audioRef.current
      if (!el) return
      el.volume = volume
      el.muted = muted
      writeStoredNumber(VOLUME_STORAGE_KEY, volume)
    }, [volume, muted])

    // Resolve the loopback HTTP media server URL once so `<audio>` streams via
    // HTTP/1.1 Range requests instead of WebKitGTK's broken custom `wails://` scheme.
    useEffect(() => {
      let cancelled = false
      LibraryService.GetMediaBaseURL()
        .then((url) => {
          if (!cancelled) {
            setMediaBaseUrl((url || '').replace(/\/+$/, ''))
          }
        })
        .catch(() => {
          if (!cancelled) setMediaBaseUrl('')
        })
      return () => {
        cancelled = true
      }
    }, [])

    // Only call load() explicitly for the Blob URL fallback; calling it on loopback HTTP
    // tears down the playbin pipeline WebKitGTK just started for the new `src` attribute.
    useEffect(() => {
      const el = audioRef.current
      if (!el || !audioSrc.startsWith('blob:')) return
      el.load()
    }, [audioSrc])

    // Load chapter markers over the same-origin Wails route (avoids CORS against loopback).
    useEffect(() => {
      const controller = new AbortController()
      setChapters([])
      onTocReady?.([])

      fetch(`/local/audio/${item.id}/chapters`, { signal: controller.signal })
        .then(async (res) => {
          if (!res.ok) return [] as AudioChapter[]
          const data: unknown = await res.json()
          if (!Array.isArray(data)) return [] as AudioChapter[]
          return data
            .filter(
              (ch): ch is AudioChapter =>
                typeof ch === 'object' &&
                ch !== null &&
                typeof (ch as AudioChapter).startSec === 'number' &&
                Number.isFinite((ch as AudioChapter).startSec),
            )
            .map((ch, idx) => ({
              index: typeof ch.index === 'number' ? ch.index : idx + 1,
              title: typeof ch.title === 'string' && ch.title.trim() ? ch.title.trim() : `Chapter ${idx + 1}`,
              startSec: Math.max(0, ch.startSec),
              endSec: typeof ch.endSec === 'number' && Number.isFinite(ch.endSec) ? ch.endSec : 0,
            }))
        })
        .then((list) => {
          if (controller.signal.aborted) return
          setChapters(list)
          onTocReady?.(
            list.map((ch) => ({
              label: `${ch.title}  ·  ${formatDuration(ch.startSec)}`,
              href: String(ch.startSec),
            })),
          )
        })
        .catch(() => {
          // Silently ignore when the backend endpoint is not implemented yet.
        })

      return () => {
        controller.abort()
        onTocReady?.([])
      }
    }, [item.id, onTocReady])

    // Reset state and point `<audio>` at the loopback HTTP URL once resolved.
    useEffect(() => {
      if (mediaBaseUrl === null) return
      restoredRef.current = false
      lastReportRef.current = 0
      blobFallbackAttemptedRef.current = false
      pendingSeekRef.current = null
      setAudioSrc(`${mediaBaseUrl}/local/book/${item.id}`)
      setBuffering(false)
      setStatusMessage('')
      setPlaying(false)
      setCurrentTime(0)
      setDuration(0)
      setSleepSecondsLeft(null)

      return () => {
        abortRef.current?.abort()
        abortRef.current = null
        if (blobUrlRef.current) {
          URL.revokeObjectURL(blobUrlRef.current)
          blobUrlRef.current = null
        }
      }
    }, [item.id, mediaBaseUrl])

    // Space toggles play/pause unless focus is inside a form control or button.
    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        if (e.code !== 'Space') return
        const target = e.target
        if (
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target instanceof HTMLSelectElement ||
          target instanceof HTMLButtonElement
        ) {
          return
        }
        e.preventDefault()
        togglePlay()
      }
      window.addEventListener('keydown', onKey)
      return () => window.removeEventListener('keydown', onKey)
    }, [togglePlay])

    // Sleep timer countdown pauses audio cleanly when it reaches zero.
    useEffect(() => {
      if (sleepSecondsLeft === null || !playing) return
      const id = window.setInterval(() => {
        setSleepSecondsLeft((prev) => {
          if (prev === null) return null
          if (prev <= 1) {
            audioRef.current?.pause()
            return null
          }
          return prev - 1
        })
      }, 1000)
      return () => window.clearInterval(id)
    }, [sleepSecondsLeft, playing])

    const handleLoadedMetadata = () => {
      const el = audioRef.current
      if (!el) return
      const dur = syncDuration()
      el.playbackRate = playbackRate
      el.volume = volume
      el.muted = muted

      // Defer restoring saved position until GStreamer's clock is actually ticking
      // (`currentTime > 0.1` in `onTimeUpdate`). Calling `el.currentTime = target` during
      // `loadedmetadata` or immediately inside `onPlaying` deadlocks WebKitGTK's playbin.
      if (!restoredRef.current && dur > 0) {
        restoredRef.current = true
        const saved = Number.parseFloat(item.progressLoc)
        let target = 0
        if (Number.isFinite(saved) && saved > 0 && saved < dur - 1) {
          target = saved
        } else if (item.progressPct > 0 && item.progressPct < 99) {
          target = (item.progressPct / 100) * dur
        }
        if (target > 0) {
          pendingSeekRef.current = target
          // Suppress the brief 0:00 blip until we jump to the resume position.
          el.muted = true
          setCurrentTime(target)
        }
      }
      setStatusMessage('')
    }

    const applyPendingSeek = useCallback(() => {
      const target = pendingSeekRef.current
      const el = audioRef.current
      if (target === null || !el) return
      const dur = syncDuration()
      if (dur <= 0 || el.seekable.length === 0) return
      pendingSeekRef.current = null
      const clamped = Math.max(0, Math.min(dur, target))
      try {
        el.currentTime = clamped
        setCurrentTime(clamped)
      } catch {
        // Ignore transient seek failures while pipeline settles.
      } finally {
        el.muted = muted
      }
    }, [syncDuration, muted])

    const loadViaBlobFallback = useCallback(async () => {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      setBuffering(true)
      setPlaying(false)
      setStatusMessage('Buffering audio for WebView playback...')

      try {
        const res = await fetch(`/local/book/${item.id}`, {
          signal: controller.signal,
        })
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} while loading audio`)
        }
        const rawBlob = await res.blob()
        if (controller.signal.aborted) return

        const mime =
          rawBlob.type && rawBlob.type !== 'application/octet-stream'
            ? rawBlob.type
            : item.mimeType || fallbackAudioMime(item.format)
        const typedBlob =
          rawBlob.type === mime ? rawBlob : new Blob([rawBlob], { type: mime })

        if (blobUrlRef.current) {
          URL.revokeObjectURL(blobUrlRef.current)
        }
        const nextUrl = URL.createObjectURL(typedBlob)
        blobUrlRef.current = nextUrl
        setBuffering(false)
        setStatusMessage('')
        setAudioSrc(nextUrl)
      } catch (err) {
        if (controller.signal.aborted) return
        setBuffering(false)
        setStatusMessage('')
        onError(
          err instanceof Error
            ? `Failed to buffer audio (${err.message})`
            : 'Failed to buffer audio',
        )
      }
    }, [item.id, item.format, item.mimeType, onError])

    const handleMediaError = () => {
      const el = audioRef.current
      const code = el?.error?.code
      const detail = el?.error?.message?.trim()

      // WebKitGTK 6.0's GStreamer pipeline often rejects custom `wails://` URI schemes on `<audio>`.
      // Only fall back to fetch -> Blob URL when not already streaming over loopback HTTP.
      if (
        !audioSrc.startsWith('http://') &&
        !blobFallbackAttemptedRef.current &&
        (code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED ||
          code === MediaError.MEDIA_ERR_NETWORK)
      ) {
        blobFallbackAttemptedRef.current = true
        void loadViaBlobFallback()
        return
      }

      const reason =
        code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
          ? `Audio codec or container (.${item.format}, ${item.mimeType || 'unknown MIME'}) is not supported by this WebView${detail ? ` (${detail})` : ''}`
          : code === MediaError.MEDIA_ERR_DECODE
            ? `Audio file appears corrupted or uses an unsupported encoding${detail ? ` (${detail})` : ''}`
            : code === MediaError.MEDIA_ERR_NETWORK
              ? `Failed to stream audio from the local server${detail ? ` (${detail})` : ''}`
              : detail || 'Unable to play this audio file'
      setBuffering(false)
      setStatusMessage('')
      setPlaying(false)
      onError(reason)
    }

    const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0
    const remaining = Math.max(0, duration - currentTime)

    return (
      <div className="relative flex h-full w-full flex-col items-center justify-center overflow-y-auto bg-[#0e141b] px-5 py-8">
        {/* Hidden native audio element streaming over loopback HTTP Range requests */}
        <audio
          ref={audioRef}
          src={audioSrc || undefined}
          preload="auto"
          onLoadedMetadata={handleLoadedMetadata}
          onLoadedData={syncDuration}
          onDurationChange={syncDuration}
          onPlay={() => setPlaying(true)}
          onPlaying={() => {
            setPlaying(true)
            setStatusMessage('')
          }}
          onPause={() => {
            setPlaying(false)
            const el = audioRef.current
            if (el && pendingSeekRef.current === null) reportProgress(el.currentTime, el.duration, true)
          }}
          onTimeUpdate={() => {
            const el = audioRef.current
            if (!el) return
            syncDuration()
            if (pendingSeekRef.current !== null) {
              // Wait until GStreamer's clock is demonstrably ticking before seeking.
              if (!el.paused && el.currentTime > 0.1) {
                applyPendingSeek()
              }
              return
            }
            setCurrentTime(el.currentTime)
            reportProgress(el.currentTime, el.duration)
          }}
          onSeeked={() => {
            const el = audioRef.current
            if (!el) return
            setCurrentTime(el.currentTime)
            reportProgress(el.currentTime, el.duration, true)
          }}
          onEnded={() => {
            setPlaying(false)
            const el = audioRef.current
            if (el && Number.isFinite(el.duration) && el.duration > 0) {
              setCurrentTime(el.duration)
              reportProgress(el.duration, el.duration, true)
            }
          }}
          onError={handleMediaError}
        />

        {/* Atmospheric blurred cover backdrop */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {item.coverUrl ? (
            <img
              src={`${item.coverUrl}?v=${encodeURIComponent(item.updatedAt)}`}
              alt=""
              aria-hidden="true"
              className="h-full w-full scale-110 object-cover opacity-25 blur-3xl"
            />
          ) : (
            <div
              className={`h-full w-full bg-gradient-to-br opacity-40 ${placeholderGradient(
                item.title,
              )}`}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-[#0e141b]/65 via-[#0e141b]/55 to-[#0e141b]/95" />
        </div>

        {/* Player surface */}
        <div className="relative z-10 flex w-full max-w-lg flex-col items-center gap-6">
          {/* Cover art */}
          <div className="aspect-square w-52 overflow-hidden rounded-2xl border border-white/15 bg-[#16202c] shadow-2xl sm:w-64">
            {item.coverUrl ? (
              <img
                src={`${item.coverUrl}?v=${encodeURIComponent(item.updatedAt)}`}
                alt={item.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className={`flex h-full w-full flex-col items-center justify-center gap-3 bg-gradient-to-br p-6 text-center ${placeholderGradient(
                  item.title,
                )}`}
              >
                <Headphones className="h-14 w-14 text-white/60" />
                <span className="line-clamp-3 text-sm font-semibold text-white/85">
                  {item.title}
                </span>
              </div>
            )}
          </div>

          {/* Title & metadata */}
          <div className="w-full space-y-1.5 text-center">
            <span
              className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${formatBadgeClass(
                item.format,
              )}`}
            >
              {item.format}
            </span>
            <h1 className="line-clamp-2 text-xl font-bold tracking-tight text-white sm:text-2xl">
              {item.title}
            </h1>
            <p className="truncate text-sm text-[#9fb2c7]">
              {item.author || 'Unknown author'}
            </p>
            {currentChapter && (
              <p className="truncate pt-0.5 text-xs font-medium text-[#cbd6e2]">
                Ch. {currentChapterIdx + 1}/{chapters.length} · {currentChapter.title}
              </p>
            )}
            {statusMessage && (
              <p className="pt-1 text-xs font-medium text-[#66c0f4]">
                {statusMessage}
              </p>
            )}
          </div>

          {/* Seek bar & time readouts */}
          <div className="w-full space-y-2">
            <div className="relative flex h-5 items-center">
              <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-[var(--steam-accent)] transition-[width] duration-100"
                  style={{ width: `${progressPct}%` }}
                />
                {duration > 0 &&
                  chapters.slice(1).map((ch) => (
                    <div
                      key={`${ch.index}-${ch.startSec}`}
                      className="pointer-events-none absolute top-0 h-full w-px bg-[#0e141b]/80"
                      style={{ left: `${Math.min(100, (ch.startSec / duration) * 100)}%` }}
                    />
                  ))}
              </div>
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.5}
                value={Math.min(currentTime, duration || 0)}
                disabled={duration <= 0}
                onChange={(e) => seekTo(Number.parseFloat(e.target.value))}
                aria-label="Seek audio position"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
              />
              <div
                className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-white bg-[var(--steam-accent)] shadow"
                style={{ left: `${progressPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-xs font-medium tabular-nums text-[#9fb2c7]">
              <span>{formatDuration(currentTime)}</span>
              <button
                type="button"
                onClick={() => setShowRemaining((v) => !v)}
                className="rounded px-1 py-0.5 transition hover:bg-white/10 hover:text-white"
                title="Toggle remaining / total time"
              >
                {showRemaining ? `-${formatDuration(remaining)}` : formatDuration(duration)}
              </button>
            </div>
          </div>

          {/* Primary transport controls */}
          <div className="flex items-center justify-center gap-4 sm:gap-6">
            {chapters.length > 1 && (
              <button
                type="button"
                onClick={prevChapter}
                disabled={buffering}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-white/5 text-[#e6edf5] transition hover:border-[var(--steam-accent)] hover:bg-white/10 disabled:opacity-40"
                title="Previous chapter"
                aria-label="Previous chapter"
              >
                <SkipBack className="h-4.5 w-4.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => skipBy(-15)}
              disabled={buffering}
              className="relative flex h-12 w-12 items-center justify-center rounded-full border border-white/12 bg-white/5 text-[#e6edf5] transition hover:border-[var(--steam-accent)] hover:bg-white/10 disabled:opacity-40"
              title="Back 15 seconds (Left Arrow)"
              aria-label="Back 15 seconds"
            >
              <RotateCcw className="h-5 w-5" />
              <span className="absolute -bottom-4 text-[10px] font-semibold text-[#93a4b8]">
                15s
              </span>
            </button>

            <button
              type="button"
              onClick={togglePlay}
              disabled={buffering}
              className="theme-btn-action flex h-16 w-16 items-center justify-center rounded-full shadow-xl transition active:scale-95 disabled:opacity-50"
              title={playing ? 'Pause (Space)' : 'Play (Space)'}
              aria-label={playing ? 'Pause' : 'Play'}
            >
              {playing ? (
                <Pause className="h-7 w-7 fill-current" />
              ) : (
                <Play className="ml-0.5 h-7 w-7 fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={() => skipBy(30)}
              disabled={buffering}
              className="relative flex h-12 w-12 items-center justify-center rounded-full border border-white/12 bg-white/5 text-[#e6edf5] transition hover:border-[var(--steam-accent)] hover:bg-white/10 disabled:opacity-40"
              title="Forward 30 seconds (Right Arrow)"
              aria-label="Forward 30 seconds"
            >
              <RotateCw className="h-5 w-5" />
              <span className="absolute -bottom-4 text-[10px] font-semibold text-[#93a4b8]">
                30s
              </span>
            </button>

            {chapters.length > 1 && (
              <button
                type="button"
                onClick={nextChapter}
                disabled={buffering || currentChapterIdx >= chapters.length - 1}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-white/5 text-[#e6edf5] transition hover:border-[var(--steam-accent)] hover:bg-white/10 disabled:opacity-40"
                title="Next chapter"
                aria-label="Next chapter"
              >
                <SkipForward className="h-4.5 w-4.5" />
              </button>
            )}
          </div>

          {/* Secondary controls: speed, sleep timer, volume */}
          <div className="mt-2 flex w-full flex-wrap items-center justify-center gap-3 rounded-xl border border-white/10 bg-[#141c26]/80 px-4 py-3 backdrop-blur-md">
            {/* Speed pills */}
            <div className="flex items-center gap-1">
              {SPEED_OPTIONS.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setPlaybackRate(rate)}
                  className={`rounded-md px-2 py-1 text-xs font-semibold tabular-nums transition ${
                    playbackRate === rate
                      ? 'bg-[var(--steam-accent)]/25 text-[#66c0f4] ring-1 ring-[var(--steam-accent)]/60'
                      : 'text-[#93a4b8] hover:bg-white/8 hover:text-white'
                  }`}
                >
                  {rate}×
                </button>
              ))}
            </div>

            <div className="hidden h-4 w-px bg-white/12 sm:block" />

            {/* Sleep timer */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowSleepMenu((v) => !v)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  sleepSecondsLeft !== null
                    ? 'border-[var(--steam-accent)]/60 bg-[var(--steam-accent)]/20 text-[#66c0f4]'
                    : 'border-white/10 bg-white/5 text-[#cbd6e2] hover:bg-white/10'
                }`}
                title="Sleep timer"
              >
                <Moon className="h-3.5 w-3.5" />
                <span className="tabular-nums">
                  {sleepSecondsLeft !== null ? formatDuration(sleepSecondsLeft) : 'Sleep'}
                </span>
              </button>

              {showSleepMenu && (
                <div className="absolute right-0 bottom-full z-20 mb-2 flex w-28 flex-col gap-0.5 rounded-lg border border-white/12 bg-[#141c26] p-1 shadow-2xl">
                  {SLEEP_OPTIONS_MIN.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => {
                        setSleepSecondsLeft(mins > 0 ? mins * 60 : null)
                        setShowSleepMenu(false)
                      }}
                      className="rounded px-2.5 py-1.5 text-left text-xs text-[#cbd6e2] transition hover:bg-white/10 hover:text-white"
                    >
                      {mins === 0 ? 'Off' : `${mins} min`}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Volume */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="rounded p-1 text-[#cbd6e2] transition hover:bg-white/10 hover:text-white"
                aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
              >
                {muted || volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-[#93a4b8]" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const next = Number.parseFloat(e.target.value)
                  setVolume(next)
                  if (next > 0 && muted) setMuted(false)
                }}
                aria-label="Volume"
                className="h-1 w-20 cursor-pointer accent-[#66c0f4]"
              />
            </div>
          </div>
        </div>
      </div>
    )
  },
)
