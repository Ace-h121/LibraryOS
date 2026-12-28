import { Copy, FilePlus2, FolderPlus, Link2, Loader2, RefreshCw, X } from 'lucide-react'
import { useState } from 'react'
import { isAndroidPlatform } from '../lib/api'
import type { ImportResult } from '../types/models'

interface ImportModalProps {
  open: boolean
  defaultCopyToManaged: boolean
  onClose: () => void
  onPickFiles: (copyToManaged: boolean) => Promise<ImportResult>
  onAddWatchedFolder: () => Promise<ImportResult>
  onScanAll: () => Promise<ImportResult>
}

/**
 * Hybrid import dialog letting the user choose between:
 * - Reference in-place (default): indexes files where they live, zero disk duplication.
 * - Copy to Library: copies imported files into LibraryOS's managed data folder.
 * Also supports adding watched folders and triggering a full rescan.
 */
export function ImportModal({
  open,
  defaultCopyToManaged,
  onClose,
  onPickFiles,
  onAddWatchedFolder,
  onScanAll,
}: ImportModalProps) {
  const android = isAndroidPlatform()
  const [copyToManaged, setCopyToManaged] = useState(android ? true : defaultCopyToManaged)
  const [busy, setBusy] = useState<string | null>(null)
  const [summary, setSummary] = useState<ImportResult | null>(null)
  const [error, setError] = useState('')

  if (!open) return null

  const runAction = async (label: string, fn: () => Promise<ImportResult>) => {
    setBusy(label)
    setError('')
    setSummary(null)
    try {
      const res = await fn()
      setSummary(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-white/12 bg-[var(--steam-bg-elevated)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/8 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Add Digital Books</h2>
            <p className="text-xs text-[#93a4b8]">
              EPUB, PDF, MOBI, AZW3, FB2, CBZ, CBR, TXT, MD, HTML & more
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#93a4b8] transition hover:bg-white/8 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          {/* Hybrid storage mode toggle (Android always copies from SAF cache into app storage) */}
          {android ? (
            <div className="rounded-xl border border-[var(--steam-accent)]/40 bg-[var(--steam-accent-soft)] p-3.5 text-left">
              <div className="flex items-center gap-2 text-sm font-medium text-white">
                <Copy className="h-4 w-4 text-[var(--steam-accent)]" />
                <span>Stored inside LibraryOS</span>
              </div>
              <p className="mt-1 text-xs text-[#93a4b8]">
                On Android, imported books are copied into private app storage so they stay available offline even if the OS clears its cache.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setCopyToManaged(false)}
                className={`flex flex-col items-start gap-1.5 rounded-xl border p-3.5 text-left transition ${
                  !copyToManaged
                    ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)] text-white'
                    : 'border-white/10 bg-[var(--steam-bg)] text-[#93a4b8] hover:border-white/25'
                }`}
              >
                <Link2
                  className={`h-4 w-4 ${!copyToManaged ? 'text-[var(--steam-accent)]' : ''}`}
                />
                <span className="text-sm font-medium">Reference in-place</span>
                <span className="text-xs text-[#93a4b8]">
                  Zero duplication. Keeps files where they live.
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCopyToManaged(true)}
                className={`flex flex-col items-start gap-1.5 rounded-xl border p-3.5 text-left transition ${
                  copyToManaged
                    ? 'border-[var(--steam-accent)] bg-[var(--steam-accent-soft)] text-white'
                    : 'border-white/10 bg-[var(--steam-bg)] text-[#93a4b8] hover:border-white/25'
                }`}
              >
                <Copy
                  className={`h-4 w-4 ${copyToManaged ? 'text-[var(--steam-accent)]' : ''}`}
                />
                <span className="text-sm font-medium">Copy to library</span>
                <span className="text-xs text-[#93a4b8]">
                  Stores a managed copy in LibraryOS data folder.
                </span>
              </button>
            </div>
          )}

          {/* Action buttons */}
          <div className="space-y-2.5">
            <button
              disabled={busy !== null}
              onClick={() => runAction('files', () => onPickFiles(android ? true : copyToManaged))}
              className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-[var(--steam-surface)] px-4 py-3 text-left text-sm font-medium text-white transition hover:border-[var(--steam-accent)] hover:brightness-115 disabled:opacity-50"
            >
              {busy === 'files' ? (
                <Loader2 className="h-5 w-5 animate-spin text-[var(--steam-accent)]" />
              ) : (
                <FilePlus2 className="h-5 w-5 text-[var(--steam-accent)]" />
              )}
              <div className="flex-1">
                <p>Select Book Files</p>
                <p className="text-xs font-normal text-[#93a4b8]">
                  Import one or multiple files ({android || copyToManaged ? 'copied' : 'referenced'})
                </p>
              </div>
            </button>

            {!android && (
              <>
                <button
                  disabled={busy !== null}
                  onClick={() => runAction('folder', onAddWatchedFolder)}
                  className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-[var(--steam-surface)] px-4 py-3 text-left text-sm font-medium text-white transition hover:border-[var(--steam-accent)] hover:brightness-115 disabled:opacity-50"
                >
                  {busy === 'folder' ? (
                    <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
                  ) : (
                    <FolderPlus className="h-5 w-5 text-emerald-400" />
                  )}
                  <div className="flex-1">
                    <p>Watch a Folder</p>
                    <p className="text-xs font-normal text-[#93a4b8]">
                      Recursively index a directory in-place and track future additions
                    </p>
                  </div>
                </button>

                <button
                  disabled={busy !== null}
                  onClick={() => runAction('scan', onScanAll)}
                  className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-[var(--steam-bg)] px-4 py-2.5 text-left text-sm font-medium text-[#cbd6e2] transition hover:border-white/25 hover:text-white disabled:opacity-50"
                >
                  {busy === 'scan' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#93a4b8]" />
                  ) : (
                    <RefreshCw className="h-4 w-4 text-[#93a4b8]" />
                  )}
                  <span>Rescan all watched folders now</span>
                </button>
              </>
            )}
          </div>

          {!android && (
            <p className="text-center text-xs text-[#627386]">
              Tip: You can also drag and drop book files directly onto the LibraryOS window.
            </p>
          )}

          {/* Outcome banner */}
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {summary && (
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/35 px-3.5 py-2.5 text-xs text-emerald-200">
              Added <strong>{summary.added}</strong> book(s) · Skipped{' '}
              <strong>{summary.skipped}</strong> duplicate(s)
              {summary.missing > 0 && ` · ${summary.missing} missing`}
              {summary.errors.length > 0 && (
                <p className="mt-1 text-amber-300">
                  {summary.errors.length} error(s): {summary.errors[0]}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
