import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useRef } from 'react'
import type { AppearancePrefs } from '../lib/theme'
import type { Item } from '../types/models'
import { BookCard } from './BookCard'

interface BookCarouselProps {
  title: string
  subtitle?: string
  items: Item[]
  appearance: AppearancePrefs
  onOpen: (item: Item) => void
  onHover?: (item: Item) => void
  onSeeAll?: () => void
}

/**
 * Horizontal snapped shelf row with subtle scroll chevrons.
 * Hovering or focusing a card updates the Home hero banner dynamically.
 */
export function BookCarousel({
  title,
  subtitle,
  items,
  appearance,
  onOpen,
  onHover,
  onSeeAll,
}: BookCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)

  if (items.length === 0) return null

  const scrollBy = (direction: -1 | 1) => {
    const el = scrollerRef.current
    if (!el) return
    el.scrollBy({
      left: direction * Math.max(el.clientWidth * 0.75, 420),
      behavior: 'smooth',
    })
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2 px-4 sm:px-8">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight text-white sm:text-lg">
            {title}
          </h2>
          {subtitle && <p className="text-xs text-[#93a4b8]">{subtitle}</p>}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {onSeeAll && (
            <button
              onClick={onSeeAll}
              className="rounded-md px-2.5 py-1 text-xs font-medium text-[var(--steam-accent)] transition hover:bg-[var(--steam-accent-soft)] sm:mr-1"
            >
              View all
            </button>
          )}
          <button
            onClick={() => scrollBy(-1)}
            className="hidden rounded-lg border border-white/10 bg-[var(--steam-bg-elevated)]/90 p-1.5 text-[#93a4b8] transition hover:border-[var(--steam-accent)]/60 hover:text-white sm:inline-flex"
            aria-label={`Scroll ${title} left`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => scrollBy(1)}
            className="hidden rounded-lg border border-white/10 bg-[var(--steam-bg-elevated)]/90 p-1.5 text-[#93a4b8] transition hover:border-[var(--steam-accent)]/60 hover:text-white sm:inline-flex"
            aria-label={`Scroll ${title} right`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="no-scrollbar flex gap-3 overflow-x-auto scroll-smooth px-4 pt-2 pb-4 sm:gap-4 sm:px-8"
      >
        {items.map((item) => (
          <BookCard
            key={item.id}
            item={item}
            compact
            appearance={appearance}
            onOpen={onOpen}
            onHover={onHover}
          />
        ))}
      </div>
    </section>
  )
}
