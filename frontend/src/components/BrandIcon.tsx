import {
  Bookmark,
  BookOpen,
  Compass,
  Feather,
  Flame,
  Glasses,
  Layers,
  Library,
  Moon,
  Scroll,
  Sparkles,
  Star,
} from 'lucide-react'
import type { BrandIconId } from '../lib/theme'

/** Registry of built-in icons selectable for the top-left brand badge. */
export const BUILTIN_BRAND_ICONS: {
  id: Exclude<BrandIconId, 'custom'>
  label: string
  Icon: typeof BookOpen
}[] = [
  { id: 'book', label: 'Book', Icon: BookOpen },
  { id: 'library', label: 'Library', Icon: Library },
  { id: 'sparkles', label: 'Sparkles', Icon: Sparkles },
  { id: 'compass', label: 'Compass', Icon: Compass },
  { id: 'feather', label: 'Feather', Icon: Feather },
  { id: 'scroll', label: 'Scroll', Icon: Scroll },
  { id: 'bookmark', label: 'Bookmark', Icon: Bookmark },
  { id: 'glasses', label: 'Glasses', Icon: Glasses },
  { id: 'flame', label: 'Flame', Icon: Flame },
  { id: 'star', label: 'Star', Icon: Star },
  { id: 'layers', label: 'Stacks', Icon: Layers },
  { id: 'moon', label: 'Moon', Icon: Moon },
]

interface BrandIconProps {
  kind: BrandIconId
  updatedVersion?: string
  size?: 'sm' | 'md' | 'lg'
}

const CONTAINER_SIZES = {
  sm: 'h-8 w-8 rounded-lg',
  md: 'h-10 w-10 rounded-xl',
  lg: 'h-12 w-12 rounded-xl',
}

const GLYPH_SIZES = {
  sm: 'h-4.5 w-4.5',
  md: 'h-5 w-5',
  lg: 'h-6 w-6',
}

/**
 * Renders the customizable top-left LibraryOS brand icon.
 * Displays either the user's uploaded local image (`/local/brand-icon`)
 * or one of the built-in Lucide icons over the active theme accent gradient.
 */
export function BrandIcon({
  kind,
  updatedVersion = '',
  size = 'sm',
}: BrandIconProps) {
  if (kind === 'custom') {
    const src = updatedVersion
      ? `/local/brand-icon?v=${encodeURIComponent(updatedVersion)}`
      : '/local/brand-icon'
    return (
      <div
        className={`flex shrink-0 items-center justify-center overflow-hidden border border-white/15 bg-[var(--steam-surface)] shadow-md ${CONTAINER_SIZES[size]}`}
      >
        <img src={src} alt="" className="h-full w-full object-cover" />
      </div>
    )
  }

  const found =
    BUILTIN_BRAND_ICONS.find((entry) => entry.id === kind) ??
    BUILTIN_BRAND_ICONS[0]
  const Glyph = found.Icon

  return (
    <div
      className={`flex shrink-0 items-center justify-center text-white shadow-md ${CONTAINER_SIZES[size]}`}
      style={{
        background:
          'linear-gradient(135deg, var(--steam-accent), var(--steam-accent-strong))',
      }}
    >
      <Glyph className={GLYPH_SIZES[size]} />
    </div>
  )
}
