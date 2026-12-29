// Small formatting & presentation helpers shared across LibraryOS UI components.

import type { ReadingStatus } from '../types/models'

/** Format raw byte counts into compact human-readable strings (e.g., "14.2 MB"). */
export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const val = bytes / Math.pow(1024, exp)
  return `${val >= 10 || exp === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[exp]}`
}

/** Format playback seconds as H:MM:SS or M:SS. */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00'
  const total = Math.floor(seconds)
  const hrs = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`
}

const AUDIO_FORMAT_SET = new Set(['mp3', 'm4a', 'm4b'])

/** Return true when the format is an audiobook played in AudioReader. */
export function isAudioFormat(format: string): boolean {
  return AUDIO_FORMAT_SET.has(format.toLowerCase())
}

/** Human-friendly relative timestamp ("Today", "3 days ago", or short date). */
export function formatRelativeDate(iso?: string | null): string {
  if (!iso) return 'Never'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Unknown'
  const diffMs = Date.now() - date.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDays = Math.floor(diffHr / 24)
  if (diffDays === 1) return 'Yesterday'
  if (diffDays < 30) return `${diffDays}d ago`
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  })
}

/** Visual metadata (label + Tailwind color classes) for each reading status. */
export const STATUS_META: Record<
  ReadingStatus,
  { label: string; className: string }
> = {
  unstarted: {
    label: 'Unstarted',
    className: 'bg-slate-700/70 text-slate-200 border-slate-500/30',
  },
  reading: {
    label: 'Reading',
    className: 'bg-sky-500/20 text-sky-300 border-sky-400/40',
  },
  finished: {
    label: 'Finished',
    className: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
  },
  reference: {
    label: 'Reference',
    className: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
  },
  dropped: {
    label: 'Dropped',
    className: 'bg-rose-500/20 text-rose-300 border-rose-400/40',
  },
}

export function toReadingStatus(status: string): ReadingStatus {
  return status in STATUS_META ? (status as ReadingStatus) : 'unstarted'
}

export function getStatusMeta(status: string): { label: string; className: string } {
  return STATUS_META[toReadingStatus(status)]
}

/** Distinct color accents per book format badge so shelves scan effortlessly. */
export function formatBadgeClass(format: string): string {
  switch (format.toLowerCase()) {
    case 'epub':
      return 'bg-sky-500/25 text-sky-200 border-sky-400/40'
    case 'pdf':
      return 'bg-rose-500/25 text-rose-200 border-rose-400/40'
    case 'cbt':
    case 'cbz':
    case 'cbr':
      return 'bg-amber-500/25 text-amber-200 border-amber-400/40'
    case 'mobi':
    case 'azw':
    case 'azw3':
    case 'kf8':
      return 'bg-violet-500/25 text-violet-200 border-violet-400/40'
    case 'fb2':
      return 'bg-teal-500/25 text-teal-200 border-teal-400/40'
    case 'md':
    case 'txt':
    case 'html':
      return 'bg-emerald-500/25 text-emerald-200 border-emerald-400/40'
    case 'mp3':
    case 'm4a':
    case 'm4b':
      return 'bg-fuchsia-500/25 text-fuchsia-200 border-fuchsia-400/40'
    default:
      return 'bg-slate-600/40 text-slate-200 border-slate-400/30'
  }
}

/** Deterministic gradient for books that do not yet have a cover image. */
export function placeholderGradient(seed: string): string {
  const palettes = [
    'from-sky-900 via-slate-900 to-indigo-950',
    'from-emerald-900 via-slate-900 to-cyan-950',
    'from-indigo-900 via-slate-900 to-violet-950',
    'from-amber-900/90 via-slate-900 to-stone-950',
    'from-rose-900/90 via-slate-900 to-slate-950',
    'from-teal-900 via-slate-900 to-blue-950',
  ]
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0
  }
  return palettes[Math.abs(hash) % palettes.length]
}

/** Extract the bare filename from a Unix or Windows path. */
export function basename(filePath: string): string {
  const parts = filePath.split(/[/\\]/)
  return parts[parts.length - 1] || filePath
}
