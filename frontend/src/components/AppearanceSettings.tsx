import { ImagePlus, Palette, RotateCcw, Sparkles, X } from 'lucide-react'
import {
  DEFAULT_APPEARANCE,
  THEME_PRESETS,
  type AppearancePrefs,
  type CardDensity,
  type CardRadius,
  type ThemeColors,
} from '../lib/theme'
import type { Item } from '../types/models'
import { BookCard } from './BookCard'
import { BrandIcon, BUILTIN_BRAND_ICONS } from './BrandIcon'

const SAMPLE_PREVIEW_ITEM: Item = {
  id: 'preview',
  title: 'The Left Hand of Darkness',
  sortTitle: 'left hand of darkness',
  author: 'Ursula K. Le Guin',
  description: '',
  language: 'en',
  publisher: '',
  publishedDate: '1969',
  format: 'epub',
  mimeType: 'application/epub+zip',
  filePath: '',
  storageMode: 'reference',
  fileSize: 0,
  fileHash: '',
  coverPath: '',
  coverUrl: '',
  pageCount: 304,
  tags: [],
  metadataJson: '{}',
  missing: false,
  status: 'reading',
  progressPct: 62,
  progressLoc: '',
  rating: 4.5,
  reviewText: '',
  addedAt: '',
  updatedAt: '',
  collectionIds: [],
}

interface AppearanceSettingsProps {
  appearance: AppearancePrefs
  onChange: (next: AppearancePrefs) => void
  onUploadBrandIcon: () => Promise<void>
  onClearBrandIcon: () => Promise<void>
}

const COLOR_FIELDS: { key: keyof ThemeColors; label: string; hint: string }[] = [
  { key: 'bg', label: 'App Background', hint: 'Main viewport canvas' },
  { key: 'bgElevated', label: 'Bars & Panels', hint: 'Top bar, cards, drawers' },
  { key: 'surface', label: 'Elevated Surface', hint: 'Active tabs & hover cards' },
  { key: 'accent', label: 'Accent & Glow', hint: 'Focus rings, underlines, links' },
  { key: 'accentStrong', label: 'Primary Button', hint: 'Add Books & save buttons' },
  { key: 'action', label: 'Read / Resume Button', hint: 'Hero & detail launch CTA' },
]

/**
 * Full offline appearance & branding studio rendered inside Settings.
 * Every control updates CSS custom properties live via `onChange`, which also
 * persists the changes into SQLite's `settings` table.
 */
export function AppearanceSettings({
  appearance,
  onChange,
  onUploadBrandIcon,
  onClearBrandIcon,
}: AppearanceSettingsProps) {
  const setColor = (key: keyof ThemeColors, value: string) => {
    onChange({
      ...appearance,
      preset: 'custom',
      colors: { ...appearance.colors, [key]: value },
    })
  }

  return (
    <div className="space-y-6">
      {/* 1. Top-Left Brand Icon & Wordmark Studio */}
      <section className="space-y-5 rounded-2xl border border-white/10 bg-[var(--steam-bg-elevated)] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Top-Left Icon & Title
            </h2>
            <p className="text-xs text-[#93a4b8]">
              Pick a built-in icon or upload any local image (stored offline).
            </p>
          </div>

          {/* Live header badge preview */}
          <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[var(--steam-bg)] px-3.5 py-2">
            <BrandIcon
              kind={appearance.brandIconKind}
              updatedVersion={appearance.brandIconUpdated}
              size="sm"
            />
            <span className="text-sm font-semibold tracking-wide text-white">
              {appearance.brandName || 'LibraryOS'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[#93a4b8]">
              Display Title
            </span>
            <input
              type="text"
              value={appearance.brandName}
              maxLength={32}
              onChange={(e) =>
                onChange({ ...appearance, brandName: e.target.value })
              }
              placeholder="LibraryOS"
              className="w-full rounded-lg border border-white/10 bg-[var(--steam-bg)] px-3 py-2 text-sm text-white placeholder-[#627386]"
            />
          </label>

          <div className="flex flex-wrap items-end gap-2">
            <button
              type="button"
              onClick={() => void onUploadBrandIcon()}
              className="theme-btn-accent flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Upload Custom Icon
            </button>
            {appearance.brandIconKind === 'custom' && (
              <button
                type="button"
                onClick={() => void onClearBrandIcon()}
                className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[var(--steam-bg)] px-3 py-2 text-xs text-[#cbd6e2] transition hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                Remove Image
              </button>
            )}
          </div>
        </div>

        {/* Built-in icon grid */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#93a4b8]">Built-in Icons</p>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {BUILTIN_BRAND_ICONS.map(({ id, label, Icon }) => {
              const active = appearance.brandIconKind === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    onChange({ ...appearance, brandIconKind: id })
                  }
                  className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-[11px] transition ${
                    active
                      ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)] text-white'
                      : 'border-white/8 bg-[var(--steam-bg)] text-[#93a4b8] hover:border-white/25 hover:text-white'
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 ${
                      active ? 'text-[var(--steam-accent)]' : ''
                    }`}
                  />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {/* 2. Curated Color Theme Presets */}
      <section className="space-y-4 rounded-2xl border border-white/10 bg-[var(--steam-bg-elevated)] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Palette className="h-4.5 w-4.5 text-[var(--steam-accent)]" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Color Themes
              </h2>
              <p className="text-xs text-[#93a4b8]">
                Start with a preset or customize every color below.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onChange({
                ...DEFAULT_APPEARANCE,
                brandName: appearance.brandName,
                brandIconKind: appearance.brandIconKind,
                brandIconUpdated: appearance.brandIconUpdated,
              })
            }
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[var(--steam-bg)] px-3 py-1.5 text-xs text-[#93a4b8] transition hover:border-white/25 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Colors & Layout
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {THEME_PRESETS.map((preset) => {
            const active = appearance.preset === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onChange({
                    ...appearance,
                    preset: preset.id,
                    colors: { ...preset.colors },
                  })
                }
                className={`flex flex-col gap-2.5 rounded-xl border p-3.5 text-left transition ${
                  active
                    ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)]'
                    : 'border-white/10 bg-[var(--steam-bg)] hover:border-white/25'
                }`}
              >
                {/* Swatch strip */}
                <div className="flex h-6 w-full overflow-hidden rounded-md border border-white/10">
                  <span className="flex-1" style={{ background: preset.colors.bg }} />
                  <span className="flex-1" style={{ background: preset.colors.surface }} />
                  <span className="flex-1" style={{ background: preset.colors.accent }} />
                  <span className="flex-1" style={{ background: preset.colors.accentStrong }} />
                  <span className="flex-1" style={{ background: preset.colors.action }} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">
                    {preset.name}
                  </p>
                  <p className="text-[11px] text-[#93a4b8]">
                    {preset.description}
                  </p>
                </div>
              </button>
            )
          })}
        </div>

        {/* Fine-grained custom color pickers */}
        <div className="border-t border-white/8 pt-4">
          <p className="mb-3 text-xs font-medium text-[#93a4b8]">
            Custom Colors{' '}
            {appearance.preset === 'custom' && (
              <span className="ml-1.5 rounded bg-[var(--steam-accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--steam-accent)]">
                Custom
              </span>
            )}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {COLOR_FIELDS.map(({ key, label, hint }) => (
              <label
                key={key}
                className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/8 bg-[var(--steam-bg)] p-3 transition hover:border-white/20"
              >
                <input
                  type="color"
                  value={appearance.colors[key]}
                  onChange={(e) => setColor(key, e.target.value)}
                  className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border border-white/15 bg-transparent p-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-white">
                    {label}
                  </p>
                  <p className="truncate text-[11px] text-[#627386]">{hint}</p>
                  <p className="font-mono text-[10px] uppercase text-[#93a4b8]">
                    {appearance.colors[key]}
                  </p>
                </div>
              </label>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Shelves, Density & Card Style */}
      <section className="space-y-5 rounded-2xl border border-white/10 bg-[var(--steam-bg-elevated)] p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4.5 w-4.5 text-[var(--steam-accent)]" />
          <div>
            <h2 className="text-base font-semibold text-white">
              Cards & Shelf Layout
            </h2>
            <p className="text-xs text-[#93a4b8]">
              Adjust cover density, corner style, and visible card overlays.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#93a4b8]">Card Size</p>
            <div className="grid grid-cols-3 gap-2">
              {(['compact', 'comfortable', 'large'] as CardDensity[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChange({ ...appearance, cardDensity: d })}
                  className={`rounded-lg border py-2 text-xs font-medium capitalize transition ${
                    appearance.cardDensity === d
                      ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)] text-white'
                      : 'border-white/10 bg-[var(--steam-bg)] text-[#93a4b8] hover:text-white'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-[#93a4b8]">Corner Roundness</p>
            <div className="grid grid-cols-3 gap-2">
              {(['sharp', 'rounded', 'soft'] as CardRadius[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onChange({ ...appearance, cardRadius: r })}
                  className={`rounded-lg border py-2 text-xs font-medium capitalize transition ${
                    appearance.cardRadius === r
                      ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)] text-white'
                      : 'border-white/10 bg-[var(--steam-bg)] text-[#93a4b8] hover:text-white'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-white/8 pt-4 sm:grid-cols-3">
          <ToggleTile
            label="Format Badges"
            desc="Show EPUB / PDF / CBZ pills"
            checked={appearance.showFormatBadges}
            onToggle={() =>
              onChange({
                ...appearance,
                showFormatBadges: !appearance.showFormatBadges,
              })
            }
          />
          <ToggleTile
            label="Progress Bars"
            desc="Show reading progress on covers"
            checked={appearance.showProgressBars}
            onToggle={() =>
              onChange({
                ...appearance,
                showProgressBars: !appearance.showProgressBars,
              })
            }
          />
          <ToggleTile
            label="Star Ratings"
            desc="Show your score on covers"
            checked={appearance.showRatingsOnCards}
            onToggle={() =>
              onChange({
                ...appearance,
                showRatingsOnCards: !appearance.showRatingsOnCards,
              })
            }
          />
        </div>

        {/* Live card preview so size, roundness, and badge toggles are visible immediately */}
        <div className="flex flex-col items-center gap-3 rounded-xl border border-white/8 bg-[var(--steam-bg)] p-5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#627386]">
            Live Card Preview ({appearance.cardDensity} · {appearance.cardRadius})
          </p>
          <BookCard
            item={SAMPLE_PREVIEW_ITEM}
            compact
            appearance={appearance}
            onOpen={() => {}}
          />
        </div>
      </section>
    </div>
  )
}

function ToggleTile({
  label,
  desc,
  checked,
  onToggle,
}: {
  label: string
  desc: string
  checked: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition ${
        checked
          ? 'border-[var(--steam-accent)]/60 bg-[var(--steam-accent-soft)]'
          : 'border-white/10 bg-[var(--steam-bg)] hover:border-white/25'
      }`}
    >
      <div className="min-w-0">
        <p className="text-xs font-semibold text-white">{label}</p>
        <p className="text-[11px] text-[#93a4b8]">{desc}</p>
      </div>
      <span
        className={`relative h-5 w-9 shrink-0 rounded-full transition ${
          checked ? 'bg-[var(--steam-accent-strong)]' : 'bg-white/15'
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
            checked ? 'left-4.5' : 'left-0.5'
          }`}
        />
      </span>
    </button>
  )
}
