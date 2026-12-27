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
      <div className="flex items-end justify-between px-8">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-white">
            {title}
          </h2>
          {subtitle && <p className="text-xs text-[#93a4b8]">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-2">
          {onSeeAll && (
            <button
              onClick={onSeeAll}
              className="mr-1 rounded-md px-2.5 py-1 text-xs font-medium text-[var(--steam-accent)] transition hover:bg-[var(--steam-accent-soft)]"
            >
              View all
            </button>
          )}
          <button
            onClick={() => scrollBy(-1)}
            className="rounded-lg border border-white/10 bg-[var(--steam-bg-elevated)]/90 p-1.5 text-[#93a4b8] transition hover:border-[var(--steam-accent)]/60 hover:text-white"
            aria-label={`Scroll ${title} left`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => scrollBy(1)}
            className="rounded-lg border border-white/10 bg-[var(--steam-bg-elevated)]/90 p-1.5 text-[#93a4b8] transition hover:border-[var(--steam-accent)]/60 hover:text-white"
            aria-label={`Scroll ${title} right`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="no-scrollbar flex gap-4 overflow-x-auto scroll-smooth px-8 pt-2 pb-4"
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
