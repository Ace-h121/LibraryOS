import { BookPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { BookCarousel } from '../components/BookCarousel'
import { HeroBanner } from '../components/HeroBanner'
import type { AppearancePrefs } from '../lib/theme'
import type { Collection, Item } from '../types/models'

interface HomeViewProps {
  items: Item[]
  collections: Collection[]
  builtinFormats: Set<string>
  appearance: AppearancePrefs
  onOpenDetail: (item: Item) => void
  onRead: (item: Item) => void
  onOpenImport: () => void
  onViewAllLibrary: () => void
  onToggleCollection: (itemId: string, collectionId: string) => Promise<void>
  onCreateCollection: (name: string) => Promise<Collection>
}

/**
 * SteamOS Big Picture-inspired home screen.
 * Features a dynamic hero banner for the most recently hovered/opened book,
 * followed by curated horizontal carousels (Continue Reading, Recently Added, Top Rated).
 */
export function HomeView({
  items,
  collections,
  builtinFormats,
  appearance,
  onOpenDetail,
  onRead,
  onOpenImport,
  onViewAllLibrary,
  onToggleCollection,
  onCreateCollection,
}: HomeViewProps) {
  const [hoveredItem, setHoveredItem] = useState<Item | null>(null)

  const continueReading = useMemo(
    () =>
      items
        .filter((it) => it.status === 'reading' || (it.progressPct > 0 && it.progressPct < 100))
        .sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''))
        .slice(0, 16),
    [items],
  )

  const recentlyAdded = useMemo(
    () =>
      [...items]
        .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
        .slice(0, 16),
    [items],
  )

  const topRated = useMemo(
    () =>
      items
        .filter((it) => it.rating !== null)
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
        .slice(0, 16),
    [items],
  )

  // Empty library onboarding state.
  if (items.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-4 text-center sm:px-6">
        <div className="max-w-md space-y-4 rounded-2xl border border-white/10 bg-[var(--steam-bg-elevated)]/90 p-6 shadow-2xl sm:p-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--steam-surface)] text-[var(--steam-accent)]">
            <BookPlus className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold text-white">Your Library is Empty</h1>
          <p className="text-sm leading-relaxed text-[#93a4b8]">
            Import EPUBs, PDFs, comics (CBZ), MOBI/AZW3, FB2, or Markdown files —
            or point LibraryOS at an existing folder without copying anything.
          </p>
          <button
            onClick={onOpenImport}
            className="mt-2 inline-flex items-center gap-2 rounded-lg bg-[var(--steam-accent-strong)] px-6 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
          >
            <BookPlus className="h-4.5 w-4.5" />
            Add Your First Books
          </button>
        </div>
      </div>
    )
  }

  // Pick the hero book: hovered card takes precedence, else latest read, else newest addition.
  const featured = hoveredItem ?? continueReading[0] ?? recentlyAdded[0]

  return (
    <div className="space-y-6 pb-12 sm:space-y-8">
      <HeroBanner
        item={featured}
        collections={collections}
        builtinFormats={builtinFormats}
        onRead={onRead}
        onDetails={onOpenDetail}
        onToggleCollection={onToggleCollection}
        onCreateCollection={onCreateCollection}
      />

      <BookCarousel
        title="Continue Reading"
        subtitle="Pick up right where you left off"
        items={continueReading}
        appearance={appearance}
        onOpen={onOpenDetail}
        onHover={setHoveredItem}
        onSeeAll={onViewAllLibrary}
      />

      <BookCarousel
        title="Recently Added"
        subtitle="Latest additions to your local shelf"
        items={recentlyAdded}
        appearance={appearance}
        onOpen={onOpenDetail}
        onHover={setHoveredItem}
        onSeeAll={onViewAllLibrary}
      />

      <BookCarousel
        title="Top Rated"
        subtitle="Your highest-rated books"
        items={topRated}
        appearance={appearance}
        onOpen={onOpenDetail}
        onHover={setHoveredItem}
        onSeeAll={onViewAllLibrary}
      />
    </div>
  )
}
