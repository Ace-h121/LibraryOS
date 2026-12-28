import type { CSSProperties } from 'react'

// Theme, branding, and UI customization definitions for LibraryOS.
//
// All preferences persist in SQLite's `settings` table under the `ui_*` prefix,
// so no schema migration is required and every tweak stays 100% offline.

export type CardDensity = 'compact' | 'comfortable' | 'large'
export type CardRadius = 'sharp' | 'rounded' | 'soft'

export type BrandIconId =
  | 'book'
  | 'library'
  | 'sparkles'
  | 'compass'
  | 'feather'
  | 'scroll'
  | 'bookmark'
  | 'glasses'
  | 'flame'
  | 'star'
  | 'layers'
  | 'moon'
  | 'custom'

export interface ThemeColors {
  bg: string
  bgElevated: string
  surface: string
  accent: string
  accentStrong: string
  action: string
}

export interface ThemePreset {
  id: string
  name: string
  description: string
  colors: ThemeColors
}

export interface AppearancePrefs {
  preset: string
  colors: ThemeColors
  cardDensity: CardDensity
  cardRadius: CardRadius
  showFormatBadges: boolean
  showProgressBars: boolean
  showRatingsOnCards: boolean
  brandName: string
  brandIconKind: BrandIconId
  brandIconUpdated: string
}

/** Curated offline color themes tuned for comfortable dark-mode reading shelves. */
export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'steam',
    name: 'SteamOS Classic',
    description: 'Deep slate navy & electric blue',
    colors: {
      bg: '#0e141b',
      bgElevated: '#171d25',
      surface: '#1b2838',
      accent: '#66c0f4',
      accentStrong: '#1a9fff',
      action: '#5ba32b',
    },
  },
  {
    id: 'nord',
    name: 'Nord Frost',
    description: 'Arctic blue-grey & glacier cyan',
    colors: {
      bg: '#1c212b',
      bgElevated: '#242a36',
      surface: '#2e3440',
      accent: '#88c0d0',
      accentStrong: '#5e81ac',
      action: '#6ea36a',
    },
  },
  {
    id: 'emerald',
    name: 'Emerald Archive',
    description: 'Pine charcoal & soft mint',
    colors: {
      bg: '#0d1513',
      bgElevated: '#131f1c',
      surface: '#192b26',
      accent: '#5eead4',
      accentStrong: '#10b981',
      action: '#16a34a',
    },
  },
  {
    id: 'amber',
    name: 'Warm Candlelight',
    description: 'Espresso dark & amber gold',
    colors: {
      bg: '#16120e',
      bgElevated: '#201a14',
      surface: '#2c231a',
      accent: '#f5b963',
      accentStrong: '#d97706',
      action: '#65a30d',
    },
  },
  {
    id: 'rose',
    name: 'Crimson Dusk',
    description: 'Plum slate & soft rose',
    colors: {
      bg: '#151018',
      bgElevated: '#1f1824',
      surface: '#2b2032',
      accent: '#f472b6',
      accentStrong: '#db2777',
      action: '#10b981',
    },
  },
  {
    id: 'midnight',
    name: 'Midnight OLED',
    description: 'True black contrast & cobalt',
    colors: {
      bg: '#050608',
      bgElevated: '#0d1016',
      surface: '#151a24',
      accent: '#7aa2f7',
      accentStrong: '#3d59a1',
      action: '#3da663',
    },
  },
]

export const DEFAULT_APPEARANCE: AppearancePrefs = {
  preset: 'steam',
  colors: { ...THEME_PRESETS[0].colors },
  cardDensity: 'comfortable',
  cardRadius: 'rounded',
  showFormatBadges: true,
  showProgressBars: true,
  showRatingsOnCards: true,
  brandName: 'LibraryOS',
  brandIconKind: 'book',
  brandIconUpdated: '',
}

const RADIUS_PX: Record<CardRadius, string> = {
  sharp: '4px',
  rounded: '12px',
  soft: '20px',
}

/** Parse persisted string key/value settings into a strongly typed AppearancePrefs object. */
export function parseAppearance(settings: Record<string, string>): AppearancePrefs {
  const def = DEFAULT_APPEARANCE
  const density = settings.ui_card_density
  const radius = settings.ui_card_radius
  const iconKind = settings.ui_brand_icon_kind as BrandIconId | undefined

  return {
    preset: settings.ui_preset || def.preset,
    colors: {
      bg: validHex(settings.ui_bg, def.colors.bg),
      bgElevated: validHex(settings.ui_bg_elevated, def.colors.bgElevated),
      surface: validHex(settings.ui_surface, def.colors.surface),
      accent: validHex(settings.ui_accent, def.colors.accent),
      accentStrong: validHex(settings.ui_accent_strong, def.colors.accentStrong),
      action: validHex(settings.ui_action, def.colors.action),
    },
    cardDensity:
      density === 'compact' || density === 'comfortable' || density === 'large'
        ? density
        : def.cardDensity,
    cardRadius:
      radius === 'sharp' || radius === 'rounded' || radius === 'soft'
        ? radius
        : def.cardRadius,
    showFormatBadges: settings.ui_show_format_badges !== 'false',
    showProgressBars: settings.ui_show_progress_bars !== 'false',
    showRatingsOnCards: settings.ui_show_ratings_on_cards !== 'false',
    brandName:
      settings.ui_brand_name !== undefined && settings.ui_brand_name.trim() !== ''
        ? settings.ui_brand_name.trim()
        : def.brandName,
    brandIconKind: iconKind || def.brandIconKind,
    brandIconUpdated: settings.ui_brand_icon_updated || '',
  }
}

/** Convert AppearancePrefs back into flat SQLite settings key/value pairs. */
export function appearanceToSettings(prefs: AppearancePrefs): Record<string, string> {
  return {
    ui_preset: prefs.preset,
    ui_bg: prefs.colors.bg,
    ui_bg_elevated: prefs.colors.bgElevated,
    ui_surface: prefs.colors.surface,
    ui_accent: prefs.colors.accent,
    ui_accent_strong: prefs.colors.accentStrong,
    ui_action: prefs.colors.action,
    ui_card_density: prefs.cardDensity,
    ui_card_radius: prefs.cardRadius,
    ui_show_format_badges: String(prefs.showFormatBadges),
    ui_show_progress_bars: String(prefs.showProgressBars),
    ui_show_ratings_on_cards: String(prefs.showRatingsOnCards),
    ui_brand_name: prefs.brandName.trim() || 'LibraryOS',
    ui_brand_icon_kind: prefs.brandIconKind,
  }
}

/**
 * Push active colors and layout tokens directly onto `<html>` CSS custom properties
 * so every themed surface, button, focus ring, and card updates instantaneously.
 */
export function applyAppearanceToDOM(prefs: AppearancePrefs): void {
  const root = document.documentElement.style
  root.setProperty('--steam-bg', prefs.colors.bg)
  root.setProperty('--steam-bg-elevated', prefs.colors.bgElevated)
  root.setProperty('--steam-surface', prefs.colors.surface)
  root.setProperty('--steam-accent', prefs.colors.accent)
  root.setProperty('--steam-accent-strong', prefs.colors.accentStrong)
  root.setProperty('--steam-action', prefs.colors.action)
  root.setProperty('--steam-accent-glow', hexToRgba(prefs.colors.accent, 0.35))
  root.setProperty('--steam-accent-soft', hexToRgba(prefs.colors.accent, 0.16))
  root.setProperty('--steam-radius', RADIUS_PX[prefs.cardRadius])
}

/**
 * Inline CSS grid layout using `auto-fill` + `minmax()` so Compact, Comfortable,
 * and Large look unmistakably different on every window size — even with few books.
 */
export function libraryGridStyle(density: CardDensity): CSSProperties {
  switch (density) {
    case 'compact':
      return {
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(124px, 100%), 1fr))',
        gap: '12px',
      }
    case 'large':
      return {
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(248px, 100%), 1fr))',
        gap: '20px',
      }
    case 'comfortable':
    default:
      return {
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(156px, 100%), 1fr))',
        gap: '16px',
      }
  }
}

/** Inline CSS grid layout for the Collections / Bookshelves screen. */
export function collectionGridStyle(density: CardDensity): CSSProperties {
  switch (density) {
    case 'compact':
      return {
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(220px, 100%), 1fr))',
        gap: '12px',
      }
    case 'large':
      return {
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(380px, 100%), 1fr))',
        gap: '24px',
      }
    case 'comfortable':
    default:
      return {
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(290px, 100%), 1fr))',
        gap: '20px',
      }
  }
}

/** Inline width for horizontal carousel cards (Home shelves & live Settings preview). */
export function carouselCardWidthPx(density: CardDensity): number {
  switch (density) {
    case 'compact':
      return 128
    case 'large':
      return 256
    case 'comfortable':
    default:
      return 184
  }
}

/** Footer padding & typography scale per card density. */
export function cardFooterClasses(density: CardDensity): {
  pad: string
  title: string
  author: string
} {
  switch (density) {
    case 'compact':
      return { pad: 'px-2 py-1.5', title: 'text-xs', author: 'text-[10px]' }
    case 'large':
      return { pad: 'px-4 py-3', title: 'text-base', author: 'text-xs' }
    case 'comfortable':
    default:
      return { pad: 'px-3 py-2.5', title: 'text-sm', author: 'text-xs' }
  }
}

function validHex(candidate: string | undefined, fallback: string): string {
  if (!candidate) return fallback
  return /^#[0-9a-fA-F]{6}$/.test(candidate.trim()) ? candidate.trim() : fallback
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return `rgba(102, 192, 244, ${alpha})`
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
