import { Star } from 'lucide-react'
import { useState } from 'react'

interface StarRatingProps {
  value: number | null
  onChange?: (next: number | null) => void
  size?: 'sm' | 'md' | 'lg'
  readOnly?: boolean
}

const SIZE_CLASSES = {
  sm: 'h-3.5 w-3.5',
  md: 'h-5 w-5',
  lg: 'h-6 w-6',
}

/**
 * Reusable 0.5–5.0 half-star rating component.
 *
 * Each star renders a muted base star underneath a clipped gold foreground star
 * (0%, 50%, or 100% width). In interactive mode, hovering the left half previews
 * `index + 0.5` and hovering the right half previews `index + 1.0`.
 */
export function StarRating({
  value,
  onChange,
  size = 'md',
  readOnly = false,
}: StarRatingProps) {
  const [hoverValue, setHoverValue] = useState<number | null>(null)
  const displayed = hoverValue ?? value ?? 0
  const iconClass = SIZE_CLASSES[size]

  const resolveHalfValue = (
    index: number,
    clientX: number,
    target: HTMLElement,
  ) => {
    const rect = target.getBoundingClientRect()
    const isLeftHalf = clientX - rect.left < rect.width / 2
    return index + (isLeftHalf ? 0.5 : 1)
  }

  return (
    <div
      className="inline-flex items-center gap-0.5"
      onMouseLeave={() => !readOnly && setHoverValue(null)}
      aria-label={
        value ? `Rated ${value.toFixed(1)} out of 5 stars` : 'Not rated'
      }
    >
      {[0, 1, 2, 3, 4].map((index) => {
        // Compute fill ratio for this star: 0, 0.5, or 1.
        const fill = Math.max(0, Math.min(1, displayed - index))
        const fillPct = fill >= 1 ? 100 : fill >= 0.5 ? 50 : 0

        if (readOnly) {
          return (
            <span key={index} className="relative inline-block">
              <Star className={`${iconClass} text-slate-600/80`} />
              {fillPct > 0 && (
                <span
                  className="pointer-events-none absolute inset-y-0 left-0 overflow-hidden"
                  style={{ width: `${fillPct}%` }}
                >
                  <Star
                    className={`${iconClass} fill-amber-400 text-amber-400`}
                  />
                </span>
              )}
            </span>
          )
        }

        return (
          <button
            key={index}
            type="button"
            className="relative inline-block cursor-pointer rounded p-0.5 transition hover:scale-110"
            onMouseMove={(e) =>
              setHoverValue(resolveHalfValue(index, e.clientX, e.currentTarget))
            }
            onClick={(e) => {
              const next = resolveHalfValue(index, e.clientX, e.currentTarget)
              // Clicking the exact same rating clears it back to unrated.
              onChange?.(value === next ? null : next)
            }}
            aria-label={`Rate ${index + 0.5} or ${index + 1} stars`}
          >
            <span className="relative block">
              <Star className={`${iconClass} text-slate-600`} />
              {fillPct > 0 && (
                <span
                  className="pointer-events-none absolute inset-y-0 left-0 overflow-hidden"
                  style={{ width: `${fillPct}%` }}
                >
                  <Star
                    className={`${iconClass} fill-amber-400 text-amber-400`}
                  />
                </span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
