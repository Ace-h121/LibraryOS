import {
  BookOpen,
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
import type { AppView, Profile } from '../types/models'

interface TopBarProps {
  activeView: AppView
  onNavigate: (view: AppView) => void
  search: string
  onSearchChange: (value: string) => void
  searchInputRef: RefObject<HTMLInputElement | null>
  profile: Profile | null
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
 * Displays primary section tabs on the left, instant search in the center,
 * and quick import/settings/profile controls on the right.
 */
export function TopBar({
  activeView,
  onNavigate,
  search,
  onSearchChange,
  searchInputRef,
  profile,
  onOpenImport,
  onOpenQuickMenu,
}: TopBarProps) {
  return (
    <header className="relative z-30 flex h-16 shrink-0 items-center justify-between border-b border-white/8 bg-[#10161e]/90 px-6 backdrop-blur-md">
      {/* Brand + primary navigation tabs */}
      <div className="flex items-center gap-6">
        <button
          onClick={() => onNavigate('home')}
          className="flex items-center gap-2.5 rounded-lg px-1 py-1 text-left transition hover:opacity-90"
          title="LibraryOS Home"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#66c0f4] to-[#1a6fb5] shadow-md shadow-sky-900/50">
            <BookOpen className="h-4.5 w-4.5 text-white" />
          </div>
          <span className="text-base font-semibold tracking-wide text-white">
            Library<span className="text-[#66c0f4]">OS</span>
          </span>
        </button>

        <nav className="flex items-center gap-1" aria-label="Main navigation">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            // Keep the Library tab highlighted while inspecting a specific book's detail page.
            const isActive =
              activeView === id || (activeView === 'detail' && id === 'library')
            return (
              <button
                key={id}
                onClick={() => onNavigate(id)}
                className={`relative flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-[#213245] text-white shadow-inner'
                    : 'text-[#93a4b8] hover:bg-white/6 hover:text-white'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${isActive ? 'text-[#66c0f4]' : ''}`}
                />
                <span>{label}</span>
                {/* Signature underline indicator under the active SteamOS tab */}
                {isActive && (
                  <span className="absolute right-2.5 bottom-0 left-2.5 h-0.5 rounded-full bg-[#66c0f4]" />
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
              // Typing from outside Library automatically navigates to filtered Library results.
              if (activeView !== 'library' && e.target.value.trim().length > 0) {
                onNavigate('library')
              }
            }}
            placeholder="Search books, authors, tags... (/)"
            className="w-full rounded-full border border-white/10 bg-[#0b1016]/85 py-1.5 pr-4 pl-9 text-sm text-[#e6edf5] placeholder-[#627386] transition focus:border-[#66c0f4]/70 focus:bg-[#0e151f]"
          />
        </div>
      </div>

      {/* Right actions: Add Books, Quick Menu, Settings, Profile Avatar */}
      <div className="flex items-center gap-2">
        <button
          onClick={onOpenImport}
          className="flex items-center gap-1.5 rounded-lg bg-[#1a9fff] px-3.5 py-2 text-sm font-medium text-white shadow-sm shadow-sky-900/40 transition hover:bg-[#38aeff]"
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
              ? 'bg-[#213245] text-[#66c0f4]'
              : 'text-[#93a4b8] hover:bg-white/8 hover:text-white'
          }`}
          title="Settings"
        >
          <Settings className="h-4.5 w-4.5" />
        </button>

        <button
          onClick={() => onNavigate('profile')}
          className="ml-1 flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-[#66c0f4]/40 bg-[#1b2838] transition hover:border-[#66c0f4]"
          title={profile?.displayName ?? 'Profile'}
        >
          {profile?.avatarUrl ? (
            <img
              src={`${profile.avatarUrl}?v=${encodeURIComponent(profile.updatedAt)}`}
              alt={profile.displayName}
              className="h-full w-full object-cover"
            />
          ) : (
            <User className="h-4 w-4 text-[#66c0f4]" />
          )}
        </button>
      </div>
    </header>
  )
}
