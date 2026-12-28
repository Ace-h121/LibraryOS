import {
  FolderKanban,
  Home,
  Library,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  User,
} from 'lucide-react'
import type { RefObject } from 'react'
import type { AppearancePrefs } from '../lib/theme'
import type { AppView, Profile } from '../types/models'
import { BrandIcon } from './BrandIcon'

interface TopBarProps {
  activeView: AppView
  onNavigate: (view: AppView) => void
  search: string
  onSearchChange: (value: string) => void
  searchInputRef: RefObject<HTMLInputElement | null>
  profile: Profile | null
  appearance: AppearancePrefs
  onOpenImport: () => void
  onOpenQuickMenu: () => void
}

const NAV_ITEMS: { id: AppView; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'collections', label: 'Collections', icon: FolderKanban },
  { id: 'profile', label: 'Profile', icon: User },
]

/**
 * Persistent SteamOS-inspired top navigation bar.
 * Displays the customizable brand icon & title on the left, primary section
 * tabs, instant search in the center, and import/settings/profile controls on the right.
 */
export function TopBar({
  activeView,
  onNavigate,
  search,
  onSearchChange,
  searchInputRef,
  profile,
  appearance,
  onOpenImport,
  onOpenQuickMenu,
}: TopBarProps) {
  const brandTitle = appearance.brandName || 'LibraryOS'

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-1 border-b border-white/8 bg-[var(--steam-bg-elevated)]/92 px-2 backdrop-blur-md sm:h-16 sm:gap-2 sm:px-6">
      {/* Customizable brand icon/title + primary navigation tabs */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-3 lg:gap-6">
        <button
          onClick={() => onNavigate('home')}
          className="flex shrink-0 items-center gap-2 rounded-lg p-1 text-left transition hover:opacity-90"
          title={`${brandTitle} Home`}
        >
          <BrandIcon
            kind={appearance.brandIconKind}
            updatedVersion={appearance.brandIconUpdated}
            size="sm"
          />
          {brandTitle === 'LibraryOS' ? (
            <span className="hidden text-base font-semibold tracking-wide text-white sm:inline">
              Library<span className="text-[var(--steam-accent)]">OS</span>
            </span>
          ) : (
            <span className="hidden max-w-[120px] truncate text-base font-semibold tracking-wide text-white sm:inline lg:max-w-[160px]">
              {brandTitle}
            </span>
          )}
        </button>

        <nav className="flex shrink-0 items-center gap-0.5 sm:gap-1" aria-label="Main navigation">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            // Keep Library highlighted while viewing a specific book's detail page.
            const isActive =
              activeView === id || (activeView === 'detail' && id === 'library')
            return (
              <button
                key={id}
                onClick={() => onNavigate(id)}
                title={label}
                aria-label={label}
                className={`relative flex shrink-0 items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium whitespace-nowrap transition sm:px-3 sm:py-2 lg:px-3.5 ${
                  isActive
                    ? 'bg-[var(--steam-surface)] text-white shadow-inner'
                    : 'text-[#93a4b8] hover:bg-white/6 hover:text-white'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-[var(--steam-accent)]' : ''
                  }`}
                />
                <span className="hidden lg:inline">{label}</span>
                {isActive && (
                  <span className="absolute right-1.5 bottom-0 left-1.5 h-0.5 rounded-full bg-[var(--steam-accent)] sm:right-2.5 sm:left-2.5" />
                )}
              </button>
            )
          })}
        </nav>
      </div>

      {/* Center search box on wide screens (xl+) — prevents colliding with nav tabs on mid-width windows */}
      <div className="mx-4 hidden min-w-[180px] max-w-sm flex-1 xl:block">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#627386]" />
          <input
            ref={searchInputRef}
            type="text"
            value={search}
            onChange={(e) => {
              onSearchChange(e.target.value)
              if (activeView !== 'library' && e.target.value.trim().length > 0) {
                onNavigate('library')
              }
            }}
            placeholder="Search books, authors, tags... (/)"
            className="w-full rounded-full border border-white/10 bg-[var(--steam-bg)]/90 py-1.5 pr-4 pl-9 text-sm text-[#e6edf5] placeholder-[#627386] transition focus:border-[var(--steam-accent)]"
          />
        </div>
      </div>

      {/* Right actions: Search icon (<xl), Add Books, Quick Menu, Settings (sm+), Profile Avatar */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <button
          onClick={() => onNavigate('library')}
          className="hidden rounded-lg p-2 text-[#93a4b8] transition hover:bg-white/8 hover:text-white sm:inline-flex xl:hidden"
          title="Search Library"
          aria-label="Search Library"
        >
          <Search className="h-4.5 w-4.5" />
        </button>

        <button
          onClick={onOpenImport}
          className="theme-btn-accent flex shrink-0 items-center gap-1.5 rounded-lg p-2 text-sm font-medium whitespace-nowrap shadow-sm sm:px-3.5 sm:py-2"
          title="Add Books"
          aria-label="Add Books"
        >
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Add Books</span>
        </button>

        <button
          onClick={onOpenQuickMenu}
          className="rounded-lg p-1.5 text-[#93a4b8] transition hover:bg-white/8 hover:text-white sm:p-2"
          title="Quick Menu (Tab)"
          aria-label="Quick Menu"
        >
          <SlidersHorizontal className="h-4.5 w-4.5" />
        </button>

        <button
          onClick={() => onNavigate('settings')}
          className={`hidden rounded-lg p-2 transition sm:inline-flex ${
            activeView === 'settings'
              ? 'bg-[var(--steam-surface)] text-[var(--steam-accent)]'
              : 'text-[#93a4b8] hover:bg-white/8 hover:text-white'
          }`}
          title="Settings & Appearance"
          aria-label="Settings"
        >
          <Settings className="h-4.5 w-4.5" />
        </button>

        <button
          onClick={() => onNavigate('profile')}
          className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--steam-accent)]/50 bg-[var(--steam-surface)] transition hover:border-[var(--steam-accent)] sm:ml-1"
          title={profile?.displayName ?? 'Profile'}
          aria-label="Profile"
        >
          {profile?.avatarUrl ? (
            <img
              src={`${profile.avatarUrl}?v=${encodeURIComponent(profile.updatedAt)}`}
              alt={profile.displayName}
              className="h-full w-full object-cover"
            />
          ) : (
            <User className="h-4 w-4 text-[var(--steam-accent)]" />
          )}
        </button>
      </div>
    </header>
  )
}
