import { AlertTriangle, BookOpen, Star } from 'lucide-react'
import { formatBadgeClass, placeholderGradient } from '../lib/format'
import {
  cardFooterClasses,
  carouselCardWidthPx,
  DEFAULT_APPEARANCE,
  type AppearancePrefs,
} from '../lib/theme'
import type { Item } from '../types/models'

interface BookCardProps {
  item: Item
  onOpen: (item: Item) => void
  onHover?: (item: Item) => void
  /** Fixed pixel width for horizontal carousels & previews; grid mode fills its column. */
  compact?: boolean
  appearance?: AppearancePrefs
}

/**
 * SteamOS-style vertical cover card driven by the active AppearancePrefs:
 * respects theme surface color, accent glow, corner radius, density, and overlay toggles.
 */
export function BookCard({
  item,
  onOpen,
  onHover,
  compact = false,
  appearance = DEFAULT_APPEARANCE,
}: BookCardProps) {
  const showProgress =
    appearance.showProgressBars &&
    item.progressPct > 0 &&
    item.status !== 'unstarted'
  const footer = cardFooterClasses(appearance.cardDensity)

  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      onMouseEnter={() => onHover?.(item)}
      onFocus={() => onHover?.(item)}
      style={
        compact
          ? { width: `${carouselCardWidthPx(appearance.cardDensity)}px` }
          : undefined
      }
      className={`steam-card group relative flex flex-col overflow-hidden border border-white/10 bg-[var(--steam-bg-elevated)] text-left ${
        compact ? 'shrink-0' : 'w-full'
      }`}
    >
      {/* 2:3 book cover frame */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[var(--steam-bg)]">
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
            <BookOpen
              className={`h-6 w-6 text-white/35 ${
                appearance.showFormatBadges ? 'mt-5' : ''
              }`}
            />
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

        {/* Top badges: optional format pill + rating or missing warning */}
        <div className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-1">
          {appearance.showFormatBadges ? (
            <span
              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider backdrop-blur-sm ${formatBadgeClass(
                item.format,
              )}`}
            >
              {item.format}
            </span>
          ) : (
            <span />
          )}

          {item.missing ? (
            <span
              className="flex items-center gap-0.5 rounded border border-rose-400/50 bg-rose-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200"
              title="File missing on disk"
            >
              <AlertTriangle className="h-2.5 w-2.5" />
              Missing
            </span>
          ) : appearance.showRatingsOnCards && item.rating !== null ? (
            <span className="flex items-center gap-0.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 backdrop-blur-sm">
              <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
              {item.rating.toFixed(1)}
            </span>
          ) : null}
        </div>

        {/* Bottom reading progress bar */}
        {showProgress && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-black/60">
            <div
              className="h-full transition-all"
              style={{
                width: `${Math.min(100, item.progressPct)}%`,
                backgroundColor:
                  item.status === 'finished' ? '#34d399' : 'var(--steam-accent)',
              }}
            />
          </div>
        )}
      </div>

      {/* Density-scaled card footer with title & author */}
      <div className={`flex flex-1 flex-col justify-between gap-0.5 ${footer.pad}`}>
        <p
          className={`line-clamp-1 font-medium text-[#e6edf5] group-hover:text-white ${footer.title}`}
        >
          {item.title}
        </p>
        <p className={`line-clamp-1 text-[#93a4b8] ${footer.author}`}>
          {item.author || 'Unknown author'}
        </p>
      </div>
    </button>
  )
}
