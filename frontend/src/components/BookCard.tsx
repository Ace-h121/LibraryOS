import { AlertTriangle, BookOpen, Star } from 'lucide-react'
import { formatBadgeClass, placeholderGradient } from '../lib/format'
import type { Item } from '../types/models'

interface BookCardProps {
  item: Item
  onOpen: (item: Item) => void
  onHover?: (item: Item) => void
  /** Fixed width for horizontal carousels; grid mode lets CSS control width. */
  compact?: boolean
}

/**
 * SteamOS-style vertical cover card.
 * Shows the book cover (or deterministic styled fallback), format pill,
 * optional star rating, missing-file badge, and a slim reading progress bar.
 */
export function BookCard({ item, onOpen, onHover, compact = false }: BookCardProps) {
  const showProgress = item.progressPct > 0 && item.status !== 'unstarted'

  return (
    <button
      onClick={() => onOpen(item)}
      onMouseEnter={() => onHover?.(item)}
      onFocus={() => onHover?.(item)}
      className={`steam-card group relative flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#171d25] text-left ${
        compact ? 'w-[172px] shrink-0 sm:w-[186px]' : 'w-full'
      }`}
    >
      {/* 2:3 book cover frame */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#0e141b]">
        {item.coverUrl ? (
          <img
            src={`${item.coverUrl}?v=${encodeURIComponent(item.updatedAt)}`}
            alt={item.title}
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div
            className={`flex h-full w-full flex-col justify-between bg-gradient-to-br p-4 ${placeholderGradient(
              item.title + item.format,
            )}`}
          >
            <BookOpen className="h-6 w-6 text-white/35" />
            <div>
              <p className="line-clamp-4 text-sm font-semibold leading-snug text-white/95">
                {item.title}
              </p>
              {item.author && (
                <p className="mt-1.5 line-clamp-1 text-xs text-white/60">
                  {item.author}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Top badges: format on the left, rating or missing indicator on the right */}
        <div className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-1">
          <span
            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider backdrop-blur-sm ${formatBadgeClass(
              item.format,
            )}`}
          >
            {item.format}
          </span>

          {item.missing ? (
            <span
              className="flex items-center gap-0.5 rounded border border-rose-400/50 bg-rose-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200"
              title="File missing on disk"
            >
              <AlertTriangle className="h-2.5 w-2.5" />
              Missing
            </span>
          ) : item.rating !== null ? (
            <span className="flex items-center gap-0.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 backdrop-blur-sm">
              <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
              {item.rating.toFixed(1)}
            </span>
          ) : null}
        </div>

        {/* Bottom reading progress bar (matches Steam library download/progress bars) */}
        {showProgress && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-black/60">
            <div
              className={`h-full transition-all ${
                item.status === 'finished' ? 'bg-emerald-400' : 'bg-[#66c0f4]'
              }`}
              style={{ width: `${Math.min(100, item.progressPct)}%` }}
            />
          </div>
        )}
      </div>

      {/* Concise card footer with title & author */}
      <div className="flex flex-1 flex-col justify-between gap-0.5 px-3 py-2.5">
        <p className="line-clamp-1 text-sm font-medium text-[#e6edf5] group-hover:text-white">
          {item.title}
        </p>
        <p className="line-clamp-1 text-xs text-[#93a4b8]">
          {item.author || 'Unknown author'}
        </p>
      </div>
    </button>
  )
}
