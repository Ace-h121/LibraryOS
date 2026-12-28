import { Check, ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export interface SelectOption<T extends string = string> {
  value: T
  label: string
}

interface SteamSelectProps<T extends string = string> {
  value: T
  options: SelectOption<T>[]
  onChange: (value: T) => void
  ariaLabel?: string
}

/**
 * Custom themed dropdown replacing native `<select>` elements.
 *
 * Why: WebKitGTK on Linux ignores CSS styling on native `<option>` popup menus,
 * which renders unreadable light text on a bright white background. Rendering the
 * menu in React guarantees consistent dark theming on Linux, macOS, and Windows.
 */
export function SteamSelect<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
}: SteamSelectProps<T>) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const selected = options.find((opt) => opt.value === value) ?? options[0]

  // Close the dropdown on outside click or Escape key.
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

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex items-center gap-2 rounded-lg border bg-[var(--steam-bg-elevated)] px-3 py-1.5 text-xs font-medium text-[#e6edf5] transition ${
          open
            ? 'border-[var(--steam-accent)]'
            : 'border-white/10 hover:border-white/25'
        }`}
      >
        <span className="whitespace-nowrap">{selected?.label ?? ''}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-[#93a4b8] transition-transform ${
            open ? 'rotate-180 text-[var(--steam-accent)]' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={ariaLabel}
          className="steam-scroll absolute left-0 z-40 mt-1.5 max-h-64 min-w-[180px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-white/12 bg-[var(--steam-bg-elevated)] p-1 shadow-2xl sm:right-0 sm:left-auto"
        >
          {options.map((opt) => {
            const active = opt.value === value
            return (
              <li key={opt.value} role="option" aria-selected={active}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(opt.value)
                    setOpen(false)
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                    active
                      ? 'bg-[var(--steam-accent-soft)] font-semibold text-white'
                      : 'text-[#cbd6e2] hover:bg-[var(--steam-surface)] hover:text-white'
                  }`}
                >
                  <span className="whitespace-nowrap">{opt.label}</span>
                  {active && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[var(--steam-accent)]" />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
