import { FolderPlus, Palette, RefreshCw, Sliders, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { AppearanceSettings } from '../components/AppearanceSettings'
import { formatRelativeDate } from '../lib/format'
import type { AppearancePrefs } from '../lib/theme'
import type { WatchedFolder } from '../types/models'

interface SettingsViewProps {
  settings: Record<string, string>
  appearance: AppearancePrefs
  watchedFolders: WatchedFolder[]
  onSaveSetting: (key: string, value: string) => Promise<void>
  onUpdateAppearance: (next: AppearancePrefs) => Promise<void>
  onUploadBrandIcon: () => Promise<void>
  onClearBrandIcon: () => Promise<void>
  onAddWatchedFolder: () => Promise<void>
  onRemoveWatchedFolder: (id: number) => Promise<void>
  onRescanAll: () => Promise<void>
}

type SettingsTab = 'appearance' | 'library'

const EXTERNAL_APP_FORMATS = ['pdf', 'epub', 'cbr', 'djvu', 'mobi', 'cbz']

/**
 * Application settings split into two focused tabs:
 * - Appearance: top-left icon/title, color presets, custom pickers, card density/style
 * - Library & Folders: default hybrid import mode, watched folders, external apps
 */
export function SettingsView({
  settings,
  appearance,
  watchedFolders,
  onSaveSetting,
  onUpdateAppearance,
  onUploadBrandIcon,
  onClearBrandIcon,
  onAddWatchedFolder,
  onRemoveWatchedFolder,
  onRescanAll,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>('appearance')
  const [scanning, setScanning] = useState(false)
  const importMode = settings.default_import_mode || 'reference'

  const handleRescan = async () => {
    setScanning(true)
    try {
      await onRescanAll()
    } finally {
      setScanning(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-5 pb-16 sm:space-y-6 sm:px-8 sm:py-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Settings</h1>
          <p className="text-xs text-[#93a4b8]">
            Customize colors, branding, and offline library behavior.
          </p>
        </div>

        {/* Tab switcher */}
        <div className="flex gap-1 rounded-xl border border-white/10 bg-[var(--steam-bg-elevated)] p-1">
          <button
            type="button"
            onClick={() => setTab('appearance')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
              tab === 'appearance'
                ? 'bg-[var(--steam-surface)] text-white shadow'
                : 'text-[#93a4b8] hover:text-white'
            }`}
          >
            <Palette
              className={`h-3.5 w-3.5 ${
                tab === 'appearance' ? 'text-[var(--steam-accent)]' : ''
              }`}
            />
            Appearance
          </button>
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
              tab === 'library'
                ? 'bg-[var(--steam-surface)] text-white shadow'
                : 'text-[#93a4b8] hover:text-white'
            }`}
          >
            <Sliders
              className={`h-3.5 w-3.5 ${
                tab === 'library' ? 'text-[var(--steam-accent)]' : ''
              }`}
            />
            Library & Folders
          </button>
        </div>
      </div>

      {tab === 'appearance' ? (
        <AppearanceSettings
          appearance={appearance}
          onChange={(next) => void onUpdateAppearance(next)}
          onUploadBrandIcon={onUploadBrandIcon}
          onClearBrandIcon={onClearBrandIcon}
        />
      ) : (
        <div className="space-y-6">
          {/* Default Import Mode */}
          <section className="space-y-3 rounded-2xl border border-white/10 bg-[var(--steam-bg-elevated)] p-4 sm:p-6">
            <h2 className="text-base font-semibold text-white">
              Default Storage Mode
            </h2>
            <p className="text-xs text-[#93a4b8]">
              Used when dragging & dropping books directly onto the LibraryOS window.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                onClick={() => onSaveSetting('default_import_mode', 'reference')}
                className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
                  importMode !== 'managed'
                    ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)] text-white'
                    : 'border-white/10 bg-[var(--steam-bg)] text-[#93a4b8] hover:text-white'
                }`}
              >
                Reference in-place (Recommended)
              </button>
              <button
                onClick={() => onSaveSetting('default_import_mode', 'managed')}
                className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
                  importMode === 'managed'
                    ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)] text-white'
                    : 'border-white/10 bg-[var(--steam-bg)] text-[#93a4b8] hover:text-white'
                }`}
              >
                Copy into LibraryOS folder
              </button>
            </div>
          </section>

          {/* Watched Folders */}
          <section className="space-y-4 rounded-2xl border border-white/10 bg-[var(--steam-bg-elevated)] p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Watched Library Folders
                </h2>
                <p className="text-xs text-[#93a4b8]">
                  Folders are scanned recursively in-place without duplicating files.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleRescan}
                  disabled={scanning}
                  className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[var(--steam-surface)] px-3 py-1.5 text-xs font-medium text-white hover:border-[var(--steam-accent)] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`}
                  />
                  Rescan All
                </button>
                <button
                  onClick={onAddWatchedFolder}
                  className="theme-btn-accent flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  Add Folder
                </button>
              </div>
            </div>

            {watchedFolders.length === 0 ? (
              <p className="rounded-lg border border-dashed border-white/10 bg-[var(--steam-bg)] py-6 text-center text-xs text-[#627386]">
                No watched folders configured yet.
              </p>
            ) : (
              <div className="space-y-2">
                {watchedFolders.map((wf) => (
                  <div
                    key={wf.id}
                    className="flex items-center justify-between gap-4 rounded-xl border border-white/8 bg-[var(--steam-bg)] px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">
                        {wf.label || wf.path}
                      </p>
                      <p className="truncate font-mono text-[11px] text-[#627386]">
                        {wf.path} · Last scanned {formatRelativeDate(wf.lastScanned)}
                      </p>
                    </div>
                    <button
                      onClick={() => onRemoveWatchedFolder(wf.id)}
                      className="rounded-lg p-1.5 text-[#93a4b8] transition hover:bg-rose-950/70 hover:text-rose-200"
                      title="Stop watching folder"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* External App Overrides */}
          <section className="space-y-4 rounded-2xl border border-white/10 bg-[var(--steam-bg-elevated)] p-4 sm:p-6">
            <div>
              <h2 className="text-base font-semibold text-white">
                External Reader Overrides
              </h2>
              <p className="text-xs text-[#93a4b8]">
                Optional executable path used when clicking "Open Externally". Leave
                blank to use your OS default application.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {EXTERNAL_APP_FORMATS.map((fmt) => {
                const key = `external_app_${fmt}`
                return (
                  <label key={fmt} className="space-y-1">
                    <span className="text-xs font-medium uppercase text-[#93a4b8]">
                      .{fmt}
                    </span>
                    <input
                      type="text"
                      defaultValue={settings[key] ?? ''}
                      onBlur={(e) => onSaveSetting(key, e.target.value.trim())}
                      placeholder="OS default handler"
                      className="w-full rounded-lg border border-white/10 bg-[var(--steam-bg)] px-3 py-1.5 font-mono text-xs text-white placeholder-[#627386]"
                    />
                  </label>
                )
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
