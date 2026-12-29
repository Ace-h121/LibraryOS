import { ArrowLeft, ArrowUpDown, BookOpen, Plus, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { AddBooksToShelfModal } from '../components/AddBooksToShelfModal'
import { BookCard } from '../components/BookCard'
import { SteamSelect } from '../components/SteamSelect'
import { getStatusMeta, toReadingStatus } from '../lib/format'
import { libraryGridStyle, type AppearancePrefs } from '../lib/theme'
import type { Collection, Item, ReadingStatus } from '../types/models'

interface LibraryViewProps {
  items: Item[]
  collections: Collection[]
  statuses: string[]
  appearance: AppearancePrefs
  search: string
  onSearchChange: (value: string) => void
  onClearSearch: () => void
  selectedCollectionId: string
  onSelectCollection: (id: string) => void
  onOpenDetail: (item: Item) => void
  onToggleCollection: (itemId: string, collectionId: string) => Promise<void>
  onBackToCollections: () => void
}

type SortKey = 'added' | 'opened' | 'title' | 'author' | 'rating' | 'size'

/**
 * Full filterable and sortable grid view of the entire library.
 * All filtering runs instantaneously in-memory against the loaded catalog.
 */
export function LibraryView({
  items,
  collections,
  statuses,
  appearance,
  search,
  onSearchChange,
  onClearSearch,
  selectedCollectionId,
  onSelectCollection,
  onOpenDetail,
  onToggleCollection,
  onBackToCollections,
}: LibraryViewProps) {
  const [formatFilter, setFormatFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<'all' | ReadingStatus>('all')
  const [sortBy, setSortBy] = useState<SortKey>('added')
  const [sortAsc, setSortAsc] = useState(false)
  const [addingBooksOpen, setAddingBooksOpen] = useState(false)

  const activeCollection = useMemo(
    () => collections.find((c) => c.id === selectedCollectionId) ?? null,
    [collections, selectedCollectionId],
  )

  // Show only format pills that actually exist in the user's library.
  const availableFormats = useMemo(() => {
    const set = new Set<string>()
    for (const it of items) set.add(it.format.toLowerCase())
    return ['all', ...Array.from(set).sort()]
  }, [items])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = items.filter((it) => {
      if (formatFilter !== 'all' && it.format.toLowerCase() !== formatFilter) {
        return false
      }
      if (statusFilter !== 'all' && it.status !== statusFilter) {
        return false
      }
      if (
        selectedCollectionId &&
        !it.collectionIds.includes(selectedCollectionId)
      ) {
        return false
      }
      if (q) {
        const hay =
          `${it.title} ${it.author} ${it.description} ${it.tags.join(' ')} ${it.format}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    const dir = sortAsc ? 1 : -1
    return list.sort((a, b) => {
      switch (sortBy) {
        case 'title':
          return a.sortTitle.localeCompare(b.sortTitle) * dir
        case 'author':
          return (
            ((a.author || 'zzz').localeCompare(b.author || 'zzz') ||
              a.sortTitle.localeCompare(b.sortTitle)) * dir
          )
        case 'opened':
          return (
            (a.lastOpenedAt ?? '').localeCompare(b.lastOpenedAt ?? '') * dir
          )
        case 'rating':
          return ((a.rating ?? -1) - (b.rating ?? -1)) * dir
        case 'size':
          return (a.fileSize - b.fileSize) * dir
        case 'added':
        default:
          return a.addedAt.localeCompare(b.addedAt) * dir
      }
    })
  }, [
    items,
    search,
    formatFilter,
    statusFilter,
    selectedCollectionId,
    sortBy,
    sortAsc,
  ])

  const hasFilters =
    formatFilter !== 'all' ||
    statusFilter !== 'all' ||
    selectedCollectionId !== '' ||
    search.trim() !== ''

  return (
    <div className="space-y-5 px-4 py-5 pb-14 sm:space-y-6 sm:px-8 sm:py-6">
      {/* Mobile / mid-width search bar (TopBar's inline search shows at xl+) */}
      <div className="relative flex items-center xl:hidden">
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#627386]" />
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search books, authors, tags..."
          className="w-full rounded-full border border-white/10 bg-[var(--steam-bg-elevated)] py-2 pr-9 pl-9 text-sm text-[#e6edf5] placeholder-[#627386] transition focus:border-[var(--steam-accent)]"
        />
        {search && (
          <button
            type="button"
            onClick={onClearSearch}
            className="absolute right-2.5 rounded-full p-1 text-[#93a4b8] hover:text-white"
            aria-label="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Header + Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          {activeCollection ? (
            <>
              <button
                type="button"
                onClick={onBackToCollections}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--steam-accent)] transition hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                All Bookshelves
              </button>
              <h1 className="text-2xl font-bold text-white">
                {activeCollection.name}
              </h1>
              <p className="text-xs text-[#93a4b8]">
                {activeCollection.description
                  ? `${activeCollection.description} · `
                  : ''}
                {filtered.length} {filtered.length === 1 ? 'book' : 'books'}
              </p>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold text-white">Library</h1>
              <p className="text-xs text-[#93a4b8]">
                Showing {filtered.length} of {items.length} book(s)
              </p>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick "Add Books" button when browsing inside a bookshelf */}
          {activeCollection && (
            <button
              type="button"
              onClick={() => setAddingBooksOpen(true)}
              className="theme-btn-accent flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold shadow-sm"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Books
            </button>
          )}

          {/* Collection dropdown */}
          {collections.length > 0 && (
            <SteamSelect
              ariaLabel="Filter by collection"
              value={selectedCollectionId}
              onChange={onSelectCollection}
              options={[
                { value: '', label: 'All Collections' },
                ...collections.map((c) => ({
                  value: c.id,
                  label: `${c.name} (${c.itemCount})`,
                })),
              ]}
            />
          )}

          {/* Sort dropdown */}
          <SteamSelect<SortKey>
            ariaLabel="Sort books by"
            value={sortBy}
            onChange={(next) => {
              setSortBy(next)
              // Default alphabetical sorts to ascending, date/rating/size to descending.
              setSortAsc(next === 'title' || next === 'author')
            }}
            options={[
              { value: 'added', label: 'Sort: Recently Added' },
              { value: 'opened', label: 'Sort: Recently Read' },
              { value: 'title', label: 'Sort: Title' },
              { value: 'author', label: 'Sort: Author' },
              { value: 'rating', label: 'Sort: Rating' },
              { value: 'size', label: 'Sort: File Size' },
            ]}
          />

          <button
            onClick={() => setSortAsc((prev) => !prev)}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-[var(--steam-bg-elevated)] px-2.5 py-1.5 text-xs text-[#93a4b8] transition hover:border-[var(--steam-accent)] hover:text-white"
            title={sortAsc ? 'Ascending' : 'Descending'}
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            <span>{sortAsc ? 'Asc' : 'Desc'}</span>
          </button>
        </div>
      </div>

      {/* Format & Status filter bars */}
      <div className="flex flex-wrap items-center gap-2">
        {availableFormats.map((fmt) => {
          const active = formatFilter === fmt
          return (
            <button
              key={fmt}
              onClick={() => setFormatFilter(fmt)}
              className={`rounded-full border px-3 py-1 text-xs font-medium uppercase tracking-wide transition ${
                active
                  ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)] text-[var(--steam-accent)]'
                  : 'border-white/10 bg-[var(--steam-bg-elevated)] text-[#93a4b8] hover:border-white/25 hover:text-white'
              }`}
            >
              {fmt === 'all' ? 'All Formats' : fmt}
            </button>
          )
        })}

        <span className="mx-1 h-4 w-px bg-white/10" />

        {['all', ...statuses].map((st) => {
          const active = statusFilter === st
          const meta = st === 'all' ? null : getStatusMeta(st)
          const label = meta ? meta.label : 'All Statuses'
          return (
            <button
              key={st}
              onClick={() =>
                setStatusFilter(st === 'all' ? 'all' : toReadingStatus(st))
              }
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                active
                  ? meta
                    ? meta.className
                    : 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)] text-[var(--steam-accent)]'
                  : 'border-white/10 bg-[var(--steam-bg-elevated)] text-[#93a4b8] hover:border-white/25 hover:text-white'
              }`}
            >
              {label}
            </button>
          )
        })}

        {hasFilters && (
          <button
            onClick={() => {
              setFormatFilter('all')
              setStatusFilter('all')
              onSelectCollection('')
              onClearSearch()
            }}
            className="ml-auto flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-[#93a4b8] transition hover:bg-white/6 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
            Reset filters
          </button>
        )}
      </div>

      {/* Responsive cover grid */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/12 bg-[var(--steam-bg-elevated)]/60 py-20 text-center">
          <BookOpen className="h-10 w-10 text-[#627386]" />
          <p className="mt-3 text-sm font-medium text-[#cbd6e2]">
            {activeCollection
              ? `No books on "${activeCollection.name}" yet`
              : 'No books match the current filters'}
          </p>
          <p className="mt-1 text-xs text-[#627386]">
            {activeCollection
              ? 'Add books that are already in your library with one click.'
              : 'Try clearing your search or choosing another format/status.'}
          </p>
          {activeCollection && (
            <button
              type="button"
              onClick={() => setAddingBooksOpen(true)}
              className="theme-btn-accent mt-4 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Books
            </button>
          )}
        </div>
      ) : (
        <div className="grid" style={libraryGridStyle(appearance.cardDensity)}>
          {filtered.map((item) => (
            <BookCard
              key={item.id}
              item={item}
              appearance={appearance}
              onOpen={onOpenDetail}
            />
          ))}
        </div>
      )}

      {addingBooksOpen && activeCollection && (
        <AddBooksToShelfModal
          collection={activeCollection}
          items={items}
          onToggleCollection={onToggleCollection}
          onClose={() => setAddingBooksOpen(false)}
        />
      )}
    </div>
  )
}
