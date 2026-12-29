import { Check, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { getStatusMeta, toReadingStatus } from '../lib/format'
import type { Item, ReadingStatus, ReviewInput } from '../types/models'
import { StarRating } from './StarRating'

interface ReviewEditorProps {
  item: Item
  statuses: string[]
  maxReviewLength: number
  onSave: (input: ReviewInput) => Promise<void>
}

/**
 * Personal rating, reading status, and short review editor saved to the user's local profile.
 * Statuses and max review length come from the Go backend (`LibraryService.GetCapabilities`).
 */
export function ReviewEditor({
  item,
  statuses,
  maxReviewLength,
  onSave,
}: ReviewEditorProps) {
  const [rating, setRating] = useState<number | null>(item.rating)
  const [reviewText, setReviewText] = useState(item.reviewText)
  const [status, setStatus] = useState<ReadingStatus>(() => toReadingStatus(item.status))
  const [saving, setSaving] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)
  const [error, setError] = useState('')

  // Reset form state whenever the user navigates to a different book.
  useEffect(() => {
    setRating(item.rating)
    setReviewText(item.reviewText)
    setStatus(toReadingStatus(item.status))
    setError('')
    setSavedNotice(false)
  }, [item.id, item.rating, item.reviewText, item.status])

  const isDirty =
    rating !== item.rating ||
    reviewText.trim() !== item.reviewText.trim() ||
    status !== item.status

  const remaining = maxReviewLength - reviewText.length

  const handleSave = async () => {
    setSaving(true)
    setError('')
    setSavedNotice(false)
    try {
      await onSave({
        itemId: item.id,
        rating,
        reviewText,
        status,
      })
      setSavedNotice(true)
      window.setTimeout(() => setSavedNotice(false), 2200)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save review')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-white/10 bg-[var(--steam-bg-elevated)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-[#93a4b8]">
            Your Rating & Review
          </h3>
          {item.reviewUpdated && (
            <p className="mt-0.5 text-xs text-[#627386]">
              Last updated {new Date(item.reviewUpdated).toLocaleDateString()}
            </p>
          )}
        </div>

        {/* Reading status chips */}
        <div className="flex flex-wrap gap-1.5">
          {statuses.map((opt) => {
            const active = status === opt
            const meta = getStatusMeta(opt)
            return (
              <button
                key={opt}
                type="button"
                onClick={() => setStatus(toReadingStatus(opt))}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? meta.className
                    : 'border-white/10 bg-[var(--steam-bg)] text-[#93a4b8] hover:border-white/25 hover:text-white'
                }`}
              >
                {meta.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Half-star rating selector */}
      <div className="flex items-center gap-3">
        <StarRating value={rating} onChange={setRating} size="lg" />
        <span className="text-sm font-medium text-[#e6edf5]">
          {rating !== null ? `${rating.toFixed(1)} / 5.0` : 'Unrated'}
        </span>
        {rating !== null && (
          <button
            type="button"
            onClick={() => setRating(null)}
            className="text-xs text-[#627386] transition hover:text-[#93a4b8]"
          >
            Clear
          </button>
        )}
      </div>

      {/* Short review textarea with live remaining-character indicator */}
      <div>
        <textarea
          value={reviewText}
          onChange={(e) => setReviewText(e.target.value.slice(0, maxReviewLength))}
          rows={4}
          placeholder="Write a short note or review for your profile..."
          className="steam-scroll w-full resize-none rounded-lg border border-white/10 bg-[var(--steam-bg)] p-3 text-sm leading-relaxed text-[#e6edf5] placeholder-[#627386] transition focus:border-[var(--steam-accent)]"
        />
        <div className="mt-1.5 flex items-center justify-between text-xs">
          <span className={remaining < 100 ? 'text-amber-300' : 'text-[#627386]'}>
            {remaining} characters left
          </span>
          {error && <span className="text-rose-400">{error}</span>}
        </div>
      </div>

      <div className="flex items-center justify-end gap-3">
        {savedNotice && (
          <span className="flex items-center gap-1 text-xs font-medium text-emerald-400">
            <Check className="h-3.5 w-3.5" />
            Saved to profile
          </span>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !isDirty}
          className="flex items-center gap-2 rounded-lg bg-[var(--steam-accent-strong)] px-4 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{saving ? 'Saving...' : 'Save Review'}</span>
        </button>
      </div>
    </div>
  )
}
