import { BookmarkPlus, Check, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Collection, Item } from '../types/models'

interface AddToBookshelfButtonProps {
  item: Item
  collections: Collection[]
  onToggleCollection: (itemId: string, collectionId: string) => Promise<void>
  onCreateCollection: (name: string) => Promise<Collection>
  /** Visual variant for detail/hero action bars. */
  label?: string
}

/**
 * Reusable popover button for assigning a book to one or more bookshelves
 * directly from a preview (Home hero banner or Book Detail page).
 * Includes an inline "New bookshelf..." field so users can create & assign in one step.
 */
export function AddToBookshelfButton({
  item,
  collections,
  onToggleCollection,
  onCreateCollection,
  label = 'Add to Bookshelf',
}: AddToBookshelfButtonProps) {
  const [open, setOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [creating, setCreating] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  // Close popover on outside click or Escape.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  const assignedCount = item.collectionIds.length

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = newName.trim()
    if (!trimmed || creating) return
    setCreating(true)
    try {
      const created = await onCreateCollection(trimmed)
      await onToggleCollection(item.id, created.id)
      setNewName('')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-medium transition ${
          open || assignedCount > 0
            ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)] text-white'
            : 'border-white/12 bg-[var(--steam-surface)]/90 text-[#e6edf5] hover:border-[var(--steam-accent)]'
        }`}
      >
        <BookmarkPlus className="h-4 w-4 text-[var(--steam-accent)]" />
        <span>
          {assignedCount > 0 ? `${label} (${assignedCount})` : label}
        </span>
      </button>

      {open && (
        <div className="absolute left-0 z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-white/12 bg-[var(--steam-bg-elevated)] shadow-2xl">
          <div className="border-b border-white/8 px-3.5 py-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#93a4b8]">
              Bookshelves
            </p>
          </div>

          <div className="steam-scroll max-h-52 overflow-y-auto p-1.5">
            {collections.length === 0 ? (
              <p className="px-2.5 py-3 text-center text-xs text-[#627386]">
                No bookshelves yet. Create one below.
              </p>
            ) : (
              collections.map((col) => {
                const assigned = item.collectionIds.includes(col.id)
                return (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => void onToggleCollection(item.id, col.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                      assigned
                        ? 'bg-[var(--steam-accent-soft)] font-semibold text-white'
                        : 'text-[#cbd6e2] hover:bg-[var(--steam-surface)] hover:text-white'
                    }`}
                  >
                    <span className="truncate">{col.name}</span>
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        assigned
                          ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-strong)] text-white'
                          : 'border-white/20'
                      }`}
                    >
                      {assigned && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                )
              })
            )}
          </div>

          {/* Inline quick-create bookshelf input */}
          <form
            onSubmit={(e) => void handleQuickCreate(e)}
            className="flex items-center gap-1.5 border-t border-white/8 bg-[var(--steam-bg)]/60 p-2"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New bookshelf..."
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[var(--steam-bg)] px-2.5 py-1.5 text-xs text-white placeholder-[#627386] focus:border-[var(--steam-accent)]"
            />
            <button
              type="submit"
              disabled={!newName.trim() || creating}
              className="theme-btn-accent flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-40"
              title="Create bookshelf and add this book"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
