import { BookOpen, ExternalLink, Headphones, Info } from 'lucide-react'
import {
  formatBadgeClass,
  formatRelativeDate,
  getStatusMeta,
  isAudioFormat,
  placeholderGradient,
} from '../lib/format'
import type { Collection, Item } from '../types/models'
import { AddToBookshelfButton } from './AddToBookshelfButton'
import { StarRating } from './StarRating'

interface HeroBannerProps {
  item: Item
  collections: Collection[]
  builtinFormats: Set<string>
  onRead: (item: Item) => void
  onDetails: (item: Item) => void
  onToggleCollection: (itemId: string, collectionId: string) => Promise<void>
  onCreateCollection: (name: string) => Promise<Collection>
}

/**
 * Full-bleed SteamOS Big Picture hero header.
 * Softly blurs the featured book's cover as the background atmosphere, then layers
 * title, author, rating, progress bar, and the primary green Read / Resume button.
 */
export function HeroBanner({
  item,
  collections,
  builtinFormats,
  onRead,
  onDetails,
  onToggleCollection,
  onCreateCollection,
}: HeroBannerProps) {
  const canReadBuiltin = builtinFormats.has(item.format.toLowerCase())
  const isAudio = isAudioFormat(item.format)
  const statusInfo = getStatusMeta(item.status)
  const isResume = item.progressPct > 0 && item.progressPct < 100

  return (
    <section className="relative flex min-h-[240px] w-full items-end border-b border-white/8 bg-[var(--steam-bg)] sm:min-h-[340px]">
      {/* Clip only the blurred backdrop layer so popovers (e.g. Add to Bookshelf) never get clipped */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {item.coverUrl ? (
          <img
            src={`${item.coverUrl}?v=${encodeURIComponent(item.updatedAt)}`}
            alt=""
            aria-hidden="true"
            className="h-full w-full scale-110 object-cover opacity-35 blur-2xl transition-all duration-500"
          />
        ) : (
          <div
            className={`h-full w-full bg-gradient-to-br opacity-50 ${placeholderGradient(
              item.title,
            )}`}
          />
        )}

        {/* Multi-stop gradient scrim keeps white text razor-sharp regardless of cover colors */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(to top, var(--steam-bg), color-mix(in srgb, var(--steam-bg) 65%, transparent), color-mix(in srgb, var(--steam-bg) 20%, transparent))',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(to right, color-mix(in srgb, var(--steam-bg) 95%, transparent), color-mix(in srgb, var(--steam-bg) 55%, transparent), transparent)',
          }}
        />
      </div>

      <div className="relative z-10 flex w-full max-w-6xl items-end gap-5 px-4 pt-6 pb-6 sm:gap-7 sm:px-8 sm:pt-10 sm:pb-8">
        {/* Crisp foreground cover */}
        <button
          onClick={() => onDetails(item)}
          className="steam-card hidden h-[210px] w-[140px] shrink-0 overflow-hidden rounded-xl border border-white/15 bg-[var(--steam-bg-elevated)] shadow-2xl sm:block"
        >
          {item.coverUrl ? (
            <img
              src={`${item.coverUrl}?v=${encodeURIComponent(item.updatedAt)}`}
              alt={item.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div
              className={`flex h-full w-full items-center justify-center bg-gradient-to-br p-3 text-center ${placeholderGradient(
                item.title,
              )}`}
            >
              <span className="line-clamp-4 text-xs font-semibold text-white/90">
                {item.title}
              </span>
            </div>
          )}
        </button>

        {/* Metadata & CTAs */}
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${formatBadgeClass(
                item.format,
              )}`}
            >
              {item.format}
            </span>
            <span
              className={`rounded border px-2 py-0.5 text-[11px] font-medium ${statusInfo.className}`}
            >
              {statusInfo.label}
            </span>
            {item.rating !== null && (
              <span className="flex items-center gap-1.5 rounded bg-black/45 px-2 py-0.5 text-xs text-amber-200">
                <StarRating value={item.rating} readOnly size="sm" />
                <span className="font-semibold">{item.rating.toFixed(1)}</span>
              </span>
            )}
            {item.lastOpenedAt && (
              <span className="text-xs text-[#93a4b8]">
                {isAudio ? 'Last listened' : 'Last read'} {formatRelativeDate(item.lastOpenedAt)}
              </span>
            )}
          </div>

          <div>
            <h1 className="line-clamp-2 text-2xl font-bold tracking-tight text-white sm:text-3xl md:text-4xl">
              {item.title}
            </h1>
            <p className="mt-1 text-sm text-[#b8c7d9] sm:text-base">
              {item.author || 'Unknown author'}
            </p>
          </div>

          {item.description && (
            <p className="line-clamp-2 max-w-2xl text-sm leading-relaxed text-[#93a4b8]">
              {item.description}
            </p>
          )}

          {/* Reading progress readout */}
          {item.progressPct > 0 && (
            <div className="flex max-w-xs items-center gap-3 pt-0.5">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                <div
                  className={`h-full rounded-full ${
                    item.status === 'finished' ? 'bg-emerald-400' : 'bg-[var(--steam-accent)]'
                  }`}
                  style={{ width: `${Math.min(100, item.progressPct)}%` }}
                />
              </div>
              <span className="text-xs font-medium text-[#cbd6e2]">
                {Math.round(item.progressPct)}%
              </span>
            </div>
          )}

          {/* Primary actions */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={() => onRead(item)}
              className="theme-btn-action flex items-center gap-2 rounded-lg px-6 py-2.5 text-sm font-semibold shadow-lg"
            >
              {canReadBuiltin ? (
                isAudio ? (
                  <Headphones className="h-4.5 w-4.5" />
                ) : (
                  <BookOpen className="h-4.5 w-4.5" />
                )
              ) : (
                <ExternalLink className="h-4.5 w-4.5" />
              )}
              <span>
                {canReadBuiltin
                  ? isResume
                    ? `Resume · ${Math.round(item.progressPct)}%`
                    : isAudio
                      ? 'Listen Now'
                      : 'Read Now'
                  : 'Open Externally'}
              </span>
            </button>

            <button
              onClick={() => onDetails(item)}
              className="flex items-center gap-2 rounded-lg border border-white/12 bg-[var(--steam-surface)]/90 px-4 py-2.5 text-sm font-medium text-[#e6edf5] transition hover:border-[var(--steam-accent)]"
            >
              <Info className="h-4 w-4 text-[var(--steam-accent)]" />
              <span>Details & Review</span>
            </button>

            <AddToBookshelfButton
              item={item}
              collections={collections}
              onToggleCollection={onToggleCollection}
              onCreateCollection={onCreateCollection}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
