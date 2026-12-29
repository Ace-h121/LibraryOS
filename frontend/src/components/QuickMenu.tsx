import { Application, System } from '@wailsio/runtime'
import {
  FolderPlus,
  Keyboard,
  Maximize2,
  Minimize2,
  Power,
  RefreshCw,
  Settings,
  User,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { isFullscreen as checkFullscreen, onFullscreenChange, toggleFullscreen } from '../lib/window'
import type { AppView, ReadingStats } from '../types/models'

interface QuickMenuProps {
  open: boolean
  stats: ReadingStats | null
  onClose: () => void
  onNavigate: (view: AppView) => void
  onOpenImport: () => void
  onRescan: () => void
}

/**
 * SteamOS Quick-Access style slide-over panel (toggled via top bar or Tab key).
 * Provides compact library stats, fast actions, and keyboard shortcut hints.
 */
export function QuickMenu({
  open,
  stats,
  onClose,
  onNavigate,
  onOpenImport,
  onRescan,
}: QuickMenuProps) {
  const [isFullscreen, setIsFullscreen] = useState(false)
  const android = System.IsAndroid()

  // Sync fullscreen status when the Quick Menu opens and on fullscreen events.
  useEffect(() => {
    if (!open) return
    checkFullscreen()
      .then(setIsFullscreen)
      .catch(() => {})
    return onFullscreenChange(setIsFullscreen)
  }, [open])

  if (!open) return null

  const handleToggleFullscreen = async () => {
    try {
      const next = await toggleFullscreen()
      setIsFullscreen(next)
    } catch {
      // Ignore if host windowing environment blocks fullscreen.
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-80 max-w-[90vw] flex-col border-l border-white/10 bg-[var(--steam-bg-elevated)]/98 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-white">
            Quick Menu
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-[#93a4b8] transition hover:bg-white/8 hover:text-white"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="steam-scroll flex-1 space-y-6 overflow-y-auto p-5">
          {/* Compact stats snapshot */}
          {stats && (
            <div className="grid grid-cols-2 gap-2.5">
              <StatTile label="Total Books" value={String(stats.totalItems)} />
              <StatTile label="Reading" value={String(stats.readingCount)} />
              <StatTile label="Finished" value={String(stats.finishedCount)} />
              <StatTile
                label="Avg Rating"
                value={
                  stats.ratedCount > 0 ? stats.averageRating.toFixed(1) : '—'
                }
              />
            </div>
          )}

          {/* Quick actions */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#627386]">
              Actions
            </p>
            <QuickAction
              icon={FolderPlus}
              label={android ? 'Import Books' : 'Add Books / Watch Folder'}
              onClick={() => {
                onClose()
                onOpenImport()
              }}
            />
            {!android && (
              <QuickAction
                icon={RefreshCw}
                label="Rescan Watched Folders"
                onClick={() => {
                  onClose()
                  onRescan()
                }}
              />
            )}
            <QuickAction
              icon={User}
              label="Open Profile & Backups"
              onClick={() => {
                onClose()
                onNavigate('profile')
              }}
            />
            <QuickAction
              icon={Settings}
              label="Library Settings"
              onClick={() => {
                onClose()
                onNavigate('settings')
              }}
            />
          </div>

          {/* Keyboard hints (desktop only) */}
          {!android && (
            <div className="space-y-2 rounded-xl border border-white/8 bg-[var(--steam-bg)] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#93a4b8]">
                <Keyboard className="h-3.5 w-3.5 text-[var(--steam-accent)]" />
                Shortcuts
              </div>
              <ShortcutRow keys="/" desc="Focus library search" />
              <ShortcutRow keys="Tab" desc="Toggle quick menu" />
              <ShortcutRow keys="F11" desc="Toggle fullscreen" />
              <ShortcutRow keys="Esc" desc="Close reader or modal" />
              <ShortcutRow keys="← / →" desc="Turn pages in reader" />
            </div>
          )}
        </div>

        {/* SteamOS-style bottom window controls (desktop only) */}
        {!android && (
          <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-white/8 bg-[var(--steam-bg)]/60 p-4">
            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              className="flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-[var(--steam-bg-elevated)] px-3 py-2.5 text-xs font-medium text-[#e6edf5] transition hover:border-[var(--steam-accent)] hover:text-white"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4 text-[var(--steam-accent)]" />
              ) : (
                <Maximize2 className="h-4 w-4 text-[var(--steam-accent)]" />
              )}
              <span>{isFullscreen ? 'Exit Full' : 'Fullscreen'}</span>
            </button>

            <button
              type="button"
              onClick={() => void Application.Quit()}
              className="flex items-center justify-center gap-2 rounded-lg border border-rose-500/25 bg-rose-950/35 px-3 py-2.5 text-xs font-medium text-rose-200 transition hover:border-rose-400/60 hover:bg-rose-900/55 hover:text-white"
            >
              <Power className="h-4 w-4" />
              <span>Close App</span>
            </button>
          </div>
        )}
      </aside>
    </div>
  )
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/8 bg-[var(--steam-bg-elevated)] p-3">
      <p className="text-xl font-bold text-white">{value}</p>
      <p className="text-[11px] text-[#93a4b8]">{label}</p>
    </div>
  )
}

function QuickAction({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Settings
  label: string
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-lg border border-white/8 bg-[var(--steam-bg-elevated)] px-3.5 py-2.5 text-left text-sm text-[#e6edf5] transition hover:border-[var(--steam-accent)] hover:brightness-115"
    >
      <Icon className="h-4 w-4 text-[var(--steam-accent)]" />
      <span>{label}</span>
    </button>
  )
}

function ShortcutRow({ keys, desc }: { keys: string; desc: string }) {
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="text-[#93a4b8]">{desc}</span>
      <kbd className="rounded border border-white/15 bg-[var(--steam-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[#e6edf5]">
        {keys}
      </kbd>
    </div>
  )
}
