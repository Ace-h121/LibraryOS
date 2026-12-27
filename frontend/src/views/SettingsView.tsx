import { FolderPlus, RefreshCw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { formatRelativeDate } from '../lib/format'
import type { WatchedFolder } from '../types/models'

interface SettingsViewProps {
  settings: Record<string, string>
  watchedFolders: WatchedFolder[]
  onSaveSetting: (key: string, value: string) => Promise<void>
  onAddWatchedFolder: () => Promise<void>
  onRemoveWatchedFolder: (id: number) => Promise<void>
  onRescanAll: () => Promise<void>
}

const EXTERNAL_APP_FORMATS = ['pdf', 'epub', 'cbr', 'djvu', 'mobi', 'cbz']

/**
 * Application settings: default hybrid import behavior, watched library folders,
 * reader defaults, and optional per-format external application overrides.
 */
export function SettingsView({
  settings,
  watchedFolders,
  onSaveSetting,
  onAddWatchedFolder,
  onRemoveWatchedFolder,
  onRescanAll,
}: SettingsViewProps) {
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
    <div className="mx-auto max-w-4xl space-y-8 px-8 py-6 pb-16">
      <div>
        <h1 className="text-2xl font-bold text-white">Settings</h1>
        <p className="text-xs text-[#93a4b8]">
          All settings and data stay completely offline on this computer.
        </p>
      </div>

      {/* Default Import Mode */}
      <section className="space-y-3 rounded-2xl border border-white/10 bg-[#141c26] p-6">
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
                ? 'border-[#66c0f4] bg-[#66c0f4]/15 text-white'
                : 'border-white/10 bg-[#0e141b] text-[#93a4b8] hover:text-white'
            }`}
          >
            Reference in-place (Recommended)
          </button>
          <button
            onClick={() => onSaveSetting('default_import_mode', 'managed')}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
              importMode === 'managed'
                ? 'border-[#66c0f4] bg-[#66c0f4]/15 text-white'
                : 'border-white/10 bg-[#0e141b] text-[#93a4b8] hover:text-white'
            }`}
          >
            Copy into LibraryOS folder
          </button>
        </div>
      </section>

      {/* Watched Folders */}
      <section className="space-y-4 rounded-2xl border border-white/10 bg-[#141c26] p-6">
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
              className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#1f2c3a] px-3 py-1.5 text-xs font-medium text-white hover:border-[#66c0f4]/60 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`}
              />
              Rescan All
            </button>
            <button
              onClick={onAddWatchedFolder}
              className="flex items-center gap-1.5 rounded-lg bg-[#1a9fff] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#38aeff]"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Add Folder
            </button>
          </div>
        </div>

        {watchedFolders.length === 0 ? (
          <p className="rounded-lg border border-dashed border-white/10 bg-[#0e141b] py-6 text-center text-xs text-[#627386]">
            No watched folders configured yet.
          </p>
        ) : (
          <div className="space-y-2">
            {watchedFolders.map((wf) => (
              <div
                key={wf.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-white/8 bg-[#0e141b] px-4 py-3"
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
      <section className="space-y-4 rounded-2xl border border-white/10 bg-[#141c26] p-6">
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
                  className="w-full rounded-lg border border-white/10 bg-[#0e141b] px-3 py-1.5 font-mono text-xs text-white placeholder-[#627386] focus:border-[#66c0f4]/70"
                />
              </label>
            )
          })}
        </div>
      </section>
    </div>
  )
}
