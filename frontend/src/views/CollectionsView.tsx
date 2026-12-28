import { FolderKanban, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import {
  cardFooterClasses,
  collectionGridStyle,
  type AppearancePrefs,
} from '../lib/theme'
import type { Collection, Item } from '../types/models'

interface CollectionsViewProps {
  collections: Collection[]
  items: Item[]
  appearance: AppearancePrefs
  onCreate: (name: string, description: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onOpenCollection: (collectionId: string) => void
}

/**
 * Custom shelves / collections manager (e.g., "Sci-Fi", "Study", "Favorites").
 * Displays cover collages for each shelf so it matches the SteamOS collection grid.
 */
export function CollectionsView({
  collections,
  items,
  appearance,
  onCreate,
  onDelete,
  onOpenCollection,
}: CollectionsViewProps) {
  const footer = cardFooterClasses(appearance.cardDensity)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    setCreating(true)
    setError('')
    try {
      await onCreate(name.trim(), description.trim())
      setName('')
      setDescription('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create collection')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="space-y-6 px-4 py-5 pb-14 sm:space-y-8 sm:px-8 sm:py-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Collections</h1>
        <p className="text-xs text-[#93a4b8]">
          Group your books into custom shelves — books stay in your library even if a shelf is deleted.
        </p>
      </div>

      {/* Create collection form */}
      <form
        onSubmit={handleCreate}
        className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[var(--steam-bg-elevated)] p-4 sm:flex-row sm:items-end sm:p-5"
      >
        <label className="flex-1 space-y-1">
          <span className="text-xs font-medium text-[#93a4b8]">New Shelf Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Sci-Fi Classics"
            className="w-full rounded-lg border border-white/10 bg-[var(--steam-bg)] px-3 py-2 text-sm text-white placeholder-[#627386] focus:border-[var(--steam-accent)]"
          />
        </label>

        <label className="flex-[1.4] space-y-1">
          <span className="text-xs font-medium text-[#93a4b8]">
            Description (optional)
          </span>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short note about this shelf..."
            className="w-full rounded-lg border border-white/10 bg-[var(--steam-bg)] px-3 py-2 text-sm text-white placeholder-[#627386] focus:border-[var(--steam-accent)]"
          />
        </label>

        <button
          type="submit"
          disabled={creating || !name.trim()}
          className="flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--steam-accent-strong)] px-4 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-45"
        >
          <Plus className="h-4 w-4" />
          Create Shelf
        </button>
      </form>

      {error && <p className="text-xs text-rose-400">{error}</p>}

      {collections.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/12 bg-[var(--steam-bg-elevated)]/60 py-16 text-center">
          <FolderKanban className="h-10 w-10 text-[#627386]" />
          <p className="mt-3 text-sm font-medium text-[#cbd6e2]">
            No collections yet
          </p>
          <p className="mt-1 text-xs text-[#627386]">
            Create a shelf above, then assign books from any book's detail page.
          </p>
        </div>
      ) : (
        <div className="grid" style={collectionGridStyle(appearance.cardDensity)}>
          {collections.map((col) => {
            const covers = items
              .filter((it) => it.collectionIds.includes(col.id) && it.coverUrl)
              .slice(0, 4)

            return (
              <div
                key={col.id}
                className="steam-card group relative flex flex-col overflow-hidden border border-white/10 bg-[var(--steam-bg-elevated)]"
              >
                <button
                  onClick={() => onOpenCollection(col.id)}
                  className="flex flex-1 flex-col text-left"
                >
                  {/* Responsive cover mosaic that scales with card width & fills partial shelves */}
                  <div
                    className="grid aspect-[16/7] w-full gap-0.5 bg-[var(--steam-bg)]"
                    style={
                      covers.length > 0
                        ? { gridTemplateColumns: `repeat(${covers.length}, minmax(0, 1fr))` }
                        : undefined
                    }
                  >
                    {covers.length > 0 ? (
                      covers.map((it) => (
                        <img
                          key={it.id}
                          src={`${it.coverUrl}?v=${encodeURIComponent(it.updatedAt)}`}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ))
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[var(--steam-surface)] to-[var(--steam-bg)]">
                        <FolderKanban className="h-8 w-8 text-[var(--steam-accent)]/40" />
                      </div>
                    )}
                  </div>

                  <div className={`flex flex-1 flex-col justify-between ${footer.pad}`}>
                    <div>
                      <h3
                        className={`font-semibold text-white group-hover:text-[var(--steam-accent)] ${footer.title}`}
                      >
                        {col.name}
                      </h3>
                      {col.description && (
                        <p className={`mt-1 line-clamp-2 text-[#93a4b8] ${footer.author}`}>
                          {col.description}
                        </p>
                      )}
                    </div>
                    <p className={`mt-3 font-medium text-[#627386] ${footer.author}`}>
                      {col.itemCount} {col.itemCount === 1 ? 'book' : 'books'}
                    </p>
                  </div>
                </button>

                <button
                  onClick={() => onDelete(col.id)}
                  className="absolute top-2.5 right-2.5 rounded-lg bg-black/60 p-1.5 text-[#93a4b8] opacity-0 backdrop-blur-sm transition hover:bg-rose-950/90 hover:text-rose-200 group-hover:opacity-100"
                  title="Delete collection"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
