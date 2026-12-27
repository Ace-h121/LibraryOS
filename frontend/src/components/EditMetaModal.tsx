import { ImagePlus, Loader2, X } from 'lucide-react'
import { useState } from 'react'
import type { Item, UpdateMetadataInput } from '../types/models'

interface EditMetaModalProps {
  item: Item
  onClose: () => void
  onSave: (input: UpdateMetadataInput) => Promise<void>
  onPickCover: () => Promise<void>
}

/**
 * Modal for manually correcting book metadata (title, author, synopsis, tags, etc.)
 * and picking a custom local cover image.
 */
export function EditMetaModal({
  item,
  onClose,
  onSave,
  onPickCover,
}: EditMetaModalProps) {
  const [title, setTitle] = useState(item.title)
  const [author, setAuthor] = useState(item.author)
  const [description, setDescription] = useState(item.description)
  const [publisher, setPublisher] = useState(item.publisher)
  const [publishedDate, setPublishedDate] = useState(item.publishedDate)
  const [language, setLanguage] = useState(item.language)
  const [tagsText, setTagsText] = useState(item.tags.join(', '))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      setError('Title is required')
      return
    }
    setSaving(true)
    setError('')
    try {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
      await onSave({
        id: item.id,
        title: title.trim(),
        author: author.trim(),
        description: description.trim(),
        publisher: publisher.trim(),
        publishedDate: publishedDate.trim(),
        language: language.trim(),
        tags,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save metadata')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/12 bg-[var(--steam-bg-elevated)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/8 px-6 py-4">
          <h2 className="text-lg font-semibold text-white">Edit Book Metadata</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#93a4b8] transition hover:bg-white/8 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="steam-scroll max-h-[70vh] space-y-4 overflow-y-auto p-6">
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[var(--steam-bg)] p-3">
            <span className="text-xs text-[#93a4b8]">
              Replace cover artwork with a local image file
            </span>
            <button
              type="button"
              onClick={onPickCover}
              className="flex items-center gap-1.5 rounded-lg bg-[var(--steam-surface)] px-3 py-1.5 text-xs font-medium text-white transition hover:brightness-115"
            >
              <ImagePlus className="h-3.5 w-3.5 text-[var(--steam-accent)]" />
              Choose Cover
            </button>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#93a4b8]">Title</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[var(--steam-bg)] px-3 py-2 text-sm text-white focus:border-[var(--steam-accent)]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#93a4b8]">Author</span>
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[var(--steam-bg)] px-3 py-2 text-sm text-white focus:border-[var(--steam-accent)]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#93a4b8]">
              Description
            </span>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full resize-none rounded-lg border border-white/10 bg-[var(--steam-bg)] px-3 py-2 text-sm text-white focus:border-[var(--steam-accent)]"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#93a4b8]">
                Publisher
              </span>
              <input
                type="text"
                value={publisher}
                onChange={(e) => setPublisher(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[var(--steam-bg)] px-3 py-2 text-sm text-white focus:border-[var(--steam-accent)]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#93a4b8]">Date</span>
              <input
                type="text"
                value={publishedDate}
                onChange={(e) => setPublishedDate(e.target.value)}
                placeholder="2024"
                className="w-full rounded-lg border border-white/10 bg-[var(--steam-bg)] px-3 py-2 text-sm text-white focus:border-[var(--steam-accent)]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#93a4b8]">
                Language
              </span>
              <input
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                placeholder="en"
                className="w-full rounded-lg border border-white/10 bg-[var(--steam-bg)] px-3 py-2 text-sm text-white focus:border-[var(--steam-accent)]"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#93a4b8]">
              Tags (comma-separated)
            </span>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="sci-fi, classic, favorites"
              className="w-full rounded-lg border border-white/10 bg-[var(--steam-bg)] px-3 py-2 text-sm text-white focus:border-[var(--steam-accent)]"
            />
          </label>

          {error && <p className="text-xs text-rose-400">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/8 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm text-[#93a4b8] transition hover:bg-white/6 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 rounded-lg bg-[var(--steam-accent-strong)] px-4 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Changes
          </button>
        </div>
      </form>
    </div>
  )
}
