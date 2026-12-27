import { ArrowUpDown, BookOpen, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { BookCard } from '../components/BookCard'
import { STATUS_META } from '../lib/format'
import { libraryGridStyle, type AppearancePrefs } from '../lib/theme'
import type { Collection, Item, ReadingStatus } from '../types/models'

interface LibraryViewProps {
  items: Item[]
  collections: Collection[]
  appearance: AppearancePrefs
  search: string
  onClearSearch: () => void
  selectedCollectionId: string
  onSelectCollection: (id: string) => void
  onOpenDetail: (item: Item) => void
}

type SortKey = 'added' | 'opened' | 'title' | 'author' | 'rating' | 'size'

const STATUS_FILTERS: ('all' | ReadingStatus)[] = [
  'all',
  'unstarted',
  'reading',
  'finished',
  'reference',
  'dropped',
]

/**
 * Full filterable and sortable grid view of the entire library.
 * All filtering runs instantaneously in-memory against the loaded catalog.
 */
export function LibraryView({
  items,
  collections,
  appearance,
  search,
  onClearSearch,
  selectedCollectionId,
  onSelectCollection,
  onOpenDetail,
}: LibraryViewProps) {
  const [formatFilter, setFormatFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<'all' | ReadingStatus>('all')
  const [sortBy, setSortBy] = useState<SortKey>('added')
  const [sortAsc, setSortAsc] = useState(false)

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
    <div className="space-y-6 px-8 py-6 pb-14">
      {/* Header + Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Library</h1>
          <p className="text-xs text-[#93a4b8]">
            Showing {filtered.length} of {items.length} book(s)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Collection dropdown */}
          {collections.length > 0 && (
            <select
              value={selectedCollectionId}
              onChange={(e) => onSelectCollection(e.target.value)}
              className="rounded-lg border border-white/10 bg-[var(--steam-bg-elevated)] px-3 py-1.5 text-xs text-[#e6edf5] focus:border-[var(--steam-accent)]"
            >
              <option value="">All Collections</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.itemCount})
                </option>
              ))}
            </select>
          )}

          {/* Sort dropdown */}
          <select
            value={sortBy}
            onChange={(e) => {
              const next = e.target.value as SortKey
              setSortBy(next)
              // Default alphabetical sorts to ascending, date/rating/size to descending.
              setSortAsc(next === 'title' || next === 'author')
            }}
            className="rounded-lg border border-white/10 bg-[var(--steam-bg-elevated)] px-3 py-1.5 text-xs text-[#e6edf5] focus:border-[var(--steam-accent)]"
          >
            <option value="added">Sort: Recently Added</option>
            <option value="opened">Sort: Recently Read</option>
            <option value="title">Sort: Title</option>
            <option value="author">Sort: Author</option>
            <option value="rating">Sort: Rating</option>
            <option value="size">Sort: File Size</option>
          </select>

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

        {STATUS_FILTERS.map((st) => {
          const active = statusFilter === st
          const label = st === 'all' ? 'All Statuses' : STATUS_META[st].label
          return (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                active
                  ? st === 'all'
                    ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)] text-[var(--steam-accent)]'
                    : STATUS_META[st].className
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
            No books match the current filters
          </p>
          <p className="mt-1 text-xs text-[#627386]">
            Try clearing your search or choosing another format/status.
          </p>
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
    </div>
  )
}
