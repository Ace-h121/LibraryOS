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
    <header className="relative z-30 flex h-16 shrink-0 items-center justify-between border-b border-white/8 bg-[var(--steam-bg-elevated)]/92 px-3 backdrop-blur-md sm:px-6">
      {/* Customizable brand icon/title + primary navigation tabs */}
      <div className="flex min-w-0 items-center gap-2 sm:gap-6">
        <button
          onClick={() => onNavigate('home')}
          className="flex shrink-0 items-center gap-2.5 rounded-lg px-1 py-1 text-left transition hover:opacity-90"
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
            <span className="hidden max-w-[160px] truncate text-base font-semibold tracking-wide text-white sm:inline">
              {brandTitle}
            </span>
          )}
        </button>

        <nav className="flex items-center gap-0.5 sm:gap-1" aria-label="Main navigation">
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
                className={`relative flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium transition sm:px-3.5 ${
                  isActive
                    ? 'bg-[var(--steam-surface)] text-white shadow-inner'
                    : 'text-[#93a4b8] hover:bg-white/6 hover:text-white'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    isActive ? 'text-[var(--steam-accent)]' : ''
                  }`}
                />
                <span className="hidden md:inline">{label}</span>
                {isActive && (
                  <span className="absolute right-2 bottom-0 left-2 h-0.5 rounded-full bg-[var(--steam-accent)] sm:right-2.5 sm:left-2.5" />
                )}
              </button>
            )
          })}
        </nav>
      </div>

      {/* Center search box (press "/" anywhere to focus) */}
      <div className="mx-4 hidden max-w-sm flex-1 md:block">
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

      {/* Right actions: Add Books, Quick Menu, Settings, Profile Avatar */}
      <div className="flex items-center gap-2">
        <button
          onClick={onOpenImport}
          className="theme-btn-accent flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium shadow-sm"
        >
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Add Books</span>
        </button>

        <button
          onClick={onOpenQuickMenu}
          className="rounded-lg p-2 text-[#93a4b8] transition hover:bg-white/8 hover:text-white"
          title="Quick Menu (Tab)"
        >
          <SlidersHorizontal className="h-4.5 w-4.5" />
        </button>

        <button
          onClick={() => onNavigate('settings')}
          className={`rounded-lg p-2 transition ${
            activeView === 'settings'
              ? 'bg-[var(--steam-surface)] text-[var(--steam-accent)]'
              : 'text-[#93a4b8] hover:bg-white/8 hover:text-white'
          }`}
          title="Settings & Appearance"
        >
          <Settings className="h-4.5 w-4.5" />
        </button>

        <button
          onClick={() => onNavigate('profile')}
          className="ml-1 flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-[var(--steam-accent)]/50 bg-[var(--steam-surface)] transition hover:border-[var(--steam-accent)]"
          title={profile?.displayName ?? 'Profile'}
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
