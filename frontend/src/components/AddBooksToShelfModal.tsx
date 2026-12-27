import { BookOpen, Check, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatBadgeClass, placeholderGradient } from '../lib/format'
import type { Collection, Item } from '../types/models'

interface AddBooksToShelfModalProps {
  collection: Collection
  items: Item[]
  onToggleCollection: (itemId: string, collectionId: string) => Promise<void>
  onClose: () => void
}

/**
 * Modal for quickly adding/removing existing library books inside a bookshelf.
 * Every click persists immediately so users can curate large shelves effortlessly.
 */
export function AddBooksToShelfModal({
  collection,
  items,
  onToggleCollection,
  onClose,
}: AddBooksToShelfModalProps) {
  const [query, setQuery] = useState('')
  const [showOnlyUnadded, setShowOnlyUnadded] = useState(false)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return [...items]
      .filter((it) => {
        const inShelf = it.collectionIds.includes(collection.id)
        if (showOnlyUnadded && inShelf) return false
        if (!q) return true
        return `${it.title} ${it.author} ${it.format}`.toLowerCase().includes(q)
      })
      .sort((a, b) => a.sortTitle.localeCompare(b.sortTitle))
  }, [items, collection.id, query, showOnlyUnadded])

  const inShelfCount = items.filter((it) =>
    it.collectionIds.includes(collection.id),
  ).length

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[var(--steam-bg-elevated)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/8 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Add Books to "{collection.name}"
            </h2>
            <p className="text-xs text-[#93a4b8]">
              {inShelfCount} {inShelfCount === 1 ? 'book' : 'books'} currently on
              this bookshelf
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#93a4b8] transition hover:bg-white/8 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search & filter bar */}
        <div className="flex flex-wrap items-center gap-3 border-b border-white/8 bg-[var(--steam-bg)]/45 px-6 py-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#627386]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your library..."
              autoFocus
              className="w-full rounded-lg border border-white/10 bg-[var(--steam-bg)] py-1.5 pr-3 pl-9 text-sm text-white placeholder-[#627386] focus:border-[var(--steam-accent)]"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowOnlyUnadded((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              showOnlyUnadded
                ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)] text-white'
                : 'border-white/10 bg-[var(--steam-bg)] text-[#93a4b8] hover:text-white'
            }`}
          >
            Hide already added
          </button>
        </div>

        {/* Scrollable book picker list */}
        <div className="steam-scroll flex-1 overflow-y-auto p-3">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <BookOpen className="h-8 w-8 text-[#627386]" />
              <p className="mt-2 text-sm text-[#93a4b8]">
                {items.length === 0
                  ? 'Your library is empty. Import books first!'
                  : 'No matching books found.'}
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {filtered.map((it) => {
                const added = it.collectionIds.includes(collection.id)
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => void onToggleCollection(it.id, collection.id)}
                    className={`flex w-full items-center gap-3.5 rounded-xl border px-3 py-2 text-left transition ${
                      added
                        ? 'border-[var(--steam-accent)]/60 bg-[var(--steam-accent-soft)]'
                        : 'border-transparent hover:bg-[var(--steam-surface)]/80'
                    }`}
                  >
                    {/* Tiny cover thumbnail */}
                    <div className="h-12 w-8 shrink-0 overflow-hidden rounded bg-[var(--steam-bg)]">
                      {it.coverUrl ? (
                        <img
                          src={`${it.coverUrl}?v=${encodeURIComponent(it.updatedAt)}`}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div
                          className={`flex h-full w-full items-center justify-center bg-gradient-to-br text-[9px] font-bold text-white/70 ${placeholderGradient(
                            it.title,
                          )}`}
                        >
                          {it.format.slice(0, 3).toUpperCase()}
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">
                        {it.title}
                      </p>
                      <p className="truncate text-xs text-[#93a4b8]">
                        {it.author || 'Unknown author'}
                      </p>
                    </div>

                    <span
                      className={`hidden rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase sm:inline ${formatBadgeClass(
                        it.format,
                      )}`}
                    >
                      {it.format}
                    </span>

                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition ${
                        added
                          ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-strong)] text-white'
                          : 'border-white/20 text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-white/8 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="theme-btn-accent rounded-lg px-5 py-2 text-sm font-medium"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
