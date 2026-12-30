import { Events, System } from '@wailsio/runtime'
import { BookPlus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as LibraryService from '../bindings/libraryos/internal/library/service.js'
import * as ProfileService from '../bindings/libraryos/internal/profile/service.js'
import * as SettingsService from '../bindings/libraryos/internal/settings/service.js'
import { ImportModal } from './components/ImportModal'
import { QuickMenu } from './components/QuickMenu'
import { TopBar } from './components/TopBar'
import {
  appearanceToSettings,
  applyAppearanceToDOM,
  parseAppearance,
  type AppearancePrefs,
} from './lib/theme'
import { toggleFullscreen } from './lib/window'
import { ReaderShell } from './reader/ReaderShell'
import {
  AppCapabilities,
  ItemQuery,
  type AppView,
  type Collection,
  type ImportResult,
  type Item,
  type Profile,
  type ReaderPrefs,
  type ReaderTheme,
  type ReadingStats,
  type ReviewInput,
  type UpdateMetadataInput,
  type WatchedFolder,
} from './types/models'

declare global {
  interface Window {
    __libraryosHandleBack?: () => boolean
  }
}

function toStringMap(
  raw: { [key: string]: string | undefined } | null | undefined,
): Record<string, string> {
  const out: Record<string, string> = {}
  if (!raw) return out
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string') out[k] = v
  }
  return out
}
import { CollectionsView } from './views/CollectionsView'
import { HomeView } from './views/HomeView'
import { ItemDetailView } from './views/ItemDetailView'
import { LibraryView } from './views/LibraryView'
import { ProfileView } from './views/ProfileView'
import { SettingsView } from './views/SettingsView'

/**
 * Root application component coordinating navigation, backend state syncing,
 * global keyboard shortcuts, drag-and-drop import feedback, and the reader overlay.
 */
export default function App() {
  const [view, setView] = useState<AppView>('home')
  const [prevView, setPrevView] = useState<AppView>('home')
  const [items, setItems] = useState<Item[]>([])
  const [collections, setCollections] = useState<Collection[]>([])
  const [watchedFolders, setWatchedFolders] = useState<WatchedFolder[]>([])
  const [profile, setProfile] = useState<Profile | null>(null)
  const [stats, setStats] = useState<ReadingStats | null>(null)
  const [settings, setSettings] = useState<Record<string, string>>({})
  const [capabilities, setCapabilities] = useState<AppCapabilities>(
    () => new AppCapabilities(),
  )

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null)
  const [readingItemId, setReadingItemId] = useState<string | null>(null)
  const [selectedCollectionId, setSelectedCollectionId] = useState('')
  const [search, setSearch] = useState('')

  const [importOpen, setImportOpen] = useState(false)
  const [quickMenuOpen, setQuickMenuOpen] = useState(false)
  const [draggingFile, setDraggingFile] = useState(false)
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' } | null>(
    null,
  )
  const [loading, setLoading] = useState(true)

  const searchInputRef = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef(0)

  const showToast = useCallback(
    (text: string, tone: 'info' | 'error' = 'info') => {
      setToast({ text, tone })
      window.setTimeout(() => {
        setToast((curr) => (curr?.text === text ? null : curr))
      }, 3600)
    },
    [],
  )

  // Refresh the full catalog and derived stats from SQLite.
  const refreshAll = useCallback(async () => {
    const [
      nextItems,
      nextCols,
      nextProfile,
      nextStats,
      nextSettings,
      nextFolders,
      nextCaps,
    ] = await Promise.all([
      LibraryService.ListItems(new ItemQuery()),
      LibraryService.ListCollections(),
      ProfileService.GetProfile(),
      ProfileService.GetStats(),
      SettingsService.GetAll(),
      LibraryService.ListWatchedFolders(),
      LibraryService.GetCapabilities(),
    ])
    setItems(nextItems)
    setCollections(nextCols)
    setProfile(nextProfile)
    setStats(nextStats)
    setSettings(toStringMap(nextSettings))
    setWatchedFolders(nextFolders)
    setCapabilities(nextCaps)
  }, [])

  const builtinFormats = useMemo(
    () => new Set(capabilities.builtinFormats.map((f) => f.toLowerCase())),
    [capabilities.builtinFormats],
  )

  // Initial load on startup.
  useEffect(() => {
    refreshAll()
      .catch((err) => {
        showToast(
          err instanceof Error ? err.message : 'Failed to connect to LibraryOS backend',
          'error',
        )
      })
      .finally(() => setLoading(false))
  }, [refreshAll, showToast])

  // Refresh automatically whenever OS drag-and-drop imports files on the Go side.
  useEffect(() => {
    return Events.On('library:files-imported', (ev) => {
      const payload = ev.data as { result?: ImportResult; error?: string } | undefined
      if (payload?.error) {
        showToast(payload.error, 'error')
      } else if (payload?.result) {
        const { added, skipped } = payload.result
        showToast(
          `Imported ${added} book(s)${skipped > 0 ? ` · ${skipped} duplicate(s) skipped` : ''}`,
        )
      }
      void refreshAll()
    })
  }, [refreshAll, showToast])

  // Subtle visual overlay when dragging files over the window (desktop only).
  useEffect(() => {
    if (System.IsAndroid()) return
    const onEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      dragDepthRef.current += 1
      setDraggingFile(true)
    }
    const onLeave = () => {
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
      if (dragDepthRef.current === 0) setDraggingFile(false)
    }
    const onDrop = () => {
      dragDepthRef.current = 0
      setDraggingFile(false)
    }
    const onOver = (e: DragEvent) => e.preventDefault()

    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    window.addEventListener('dragover', onOver)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('dragover', onOver)
    }
  }, [])

  // Global keyboard shortcuts (inactive while fullscreen reader is open or typing in an input).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11') {
        e.preventDefault()
        void toggleFullscreen()
        return
      }
      if (readingItemId) return
      const tag = (e.target as HTMLElement | null)?.tagName
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'

      if (e.key === 'Escape') {
        if (importOpen) setImportOpen(false)
        else if (quickMenuOpen) setQuickMenuOpen(false)
        else if (view === 'detail') setView(prevView)
      } else if (e.key === '/' && !isTyping) {
        e.preventDefault()
        searchInputRef.current?.focus()
      } else if (e.key === 'Tab' && !isTyping && !importOpen) {
        e.preventDefault()
        setQuickMenuOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [readingItemId, importOpen, quickMenuOpen, view, prevView])

  // Android hardware Back button integration (called from MainActivity.onBackPressed).
  useEffect(() => {
    window.__libraryosHandleBack = () => {
      if (readingItemId) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        return true
      }
      if (importOpen) {
        setImportOpen(false)
        return true
      }
      if (quickMenuOpen) {
        setQuickMenuOpen(false)
        return true
      }
      if (view === 'detail') {
        setView(prevView)
        return true
      }
      if (view !== 'home') {
        setView('home')
        return true
      }
      return false
    }
    return () => {
      delete window.__libraryosHandleBack
    }
  }, [readingItemId, importOpen, quickMenuOpen, view, prevView])

  const selectedItem = items.find((it) => it.id === selectedItemId) ?? null
  const readingItem = items.find((it) => it.id === readingItemId) ?? null

  // Derive and apply live theme colors, density, corner radius, and branding from settings.
  const appearance = useMemo(() => parseAppearance(settings), [settings])
  useEffect(() => {
    applyAppearanceToDOM(appearance)
  }, [appearance])

  const readerPrefs: ReaderPrefs = {
    theme: ((settings.reader_theme as ReaderTheme) || 'dark') as ReaderTheme,
    fontSize: Number.parseInt(settings.reader_font_size || '18', 10) || 18,
    lineHeight: Number.parseFloat(settings.reader_line_height || '1.65') || 1.65,
    fontFamily:
      settings.reader_font_family === 'sans' || settings.reader_font_family === 'dyslexic'
        ? settings.reader_font_family
        : 'serif',
  }

  const updateReaderPrefs = async (next: ReaderPrefs) => {
    const patch = {
      reader_theme: next.theme,
      reader_font_size: String(next.fontSize),
      reader_line_height: String(next.lineHeight),
      reader_font_family: next.fontFamily,
    }
    setSettings((prev) => ({ ...prev, ...patch }))
    await SettingsService.SetMany(patch)
  }

  const navigate = (next: AppView) => {
    if (next !== 'detail') setPrevView(next)
    setView(next)
  }

  const openDetail = (item: Item) => {
    if (view !== 'detail') setPrevView(view)
    setSelectedItemId(item.id)
    setView('detail')
  }

  const openItemToRead = async (item: Item) => {
    if (builtinFormats.has(item.format.toLowerCase()) && !item.missing) {
      try {
        const updated = await LibraryService.MarkOpened(item.id)
        setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
      } catch {
        // Still allow reading even if updating timestamp failed.
      }
      setReadingItemId(item.id)
    } else {
      await openExternally(item)
    }
  }

  const openExternally = async (item: Item) => {
    try {
      await LibraryService.OpenExternally(item.id)
      await refreshAll()
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not launch external reader',
        'error',
      )
    }
  }

  const handleSaveReview = async (input: ReviewInput) => {
    await ProfileService.SaveReview(input)
    await refreshAll()
  }

  const handleUpdateMetadata = async (input: UpdateMetadataInput) => {
    await LibraryService.UpdateMetadata(input)
    await refreshAll()
    showToast('Book metadata updated')
  }

  const handleSaveSetting = async (key: string, value: string) => {
    setSettings((prev) => ({ ...prev, [key]: value }))
    await SettingsService.Set(key, value)
  }

  const handleUpdateAppearance = async (next: AppearancePrefs) => {
    const patch = appearanceToSettings(next)
    // Apply optimistically so color pickers and toggles feel instantaneous.
    setSettings((prev) => ({ ...prev, ...patch }))
    await SettingsService.SetMany(patch)
  }

  const handleUploadBrandIcon = async () => {
    try {
      const updated = await SettingsService.PickAndSetBrandIcon()
      setSettings(toStringMap(updated))
      showToast('Top-left icon updated')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update icon', 'error')
    }
  }

  const handleClearBrandIcon = async () => {
    const updated = await SettingsService.ClearBrandIcon('book')
    setSettings(toStringMap(updated))
    showToast('Reverted to built-in icon')
  }

  const handleToggleCollection = async (itemId: string, colId: string) => {
    await LibraryService.ToggleItemCollection(itemId, colId)
    await refreshAll()
  }

  const handleCreateCollection = async (name: string, desc = '') => {
    const created = await LibraryService.CreateCollection(name, desc)
    await refreshAll()
    showToast(`Created bookshelf "${name}"`)
    return created
  }

  const handleRescanAll = async () => {
    try {
      const res = await LibraryService.ScanAllWatchedFolders()
      await refreshAll()
      showToast(
        `Scan complete: ${res.added} added, ${res.skipped} unchanged${
          res.missing > 0 ? `, ${res.missing} missing` : ''
        }`,
      )
      return res
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Folder scan failed', 'error')
      throw err
    }
  }

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--steam-bg)] text-[#e6edf5]">
      <TopBar
        activeView={view}
        onNavigate={navigate}
        search={search}
        onSearchChange={setSearch}
        searchInputRef={searchInputRef}
        profile={profile}
        appearance={appearance}
        onOpenImport={() => setImportOpen(true)}
        onOpenQuickMenu={() => setQuickMenuOpen(true)}
      />

      <main className="steam-scroll relative flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-[#93a4b8]">
            Loading {appearance.brandName || 'LibraryOS'}...
          </div>
        ) : view === 'home' ? (
          <HomeView
            items={items}
            collections={collections}
            builtinFormats={builtinFormats}
            appearance={appearance}
            onOpenDetail={openDetail}
            onRead={openItemToRead}
            onOpenImport={() => setImportOpen(true)}
            onViewAllLibrary={() => navigate('library')}
            onToggleCollection={handleToggleCollection}
            onCreateCollection={handleCreateCollection}
          />
        ) : view === 'library' ? (
          <LibraryView
            items={items}
            collections={collections}
            statuses={capabilities.statuses}
            appearance={appearance}
            search={search}
            onSearchChange={setSearch}
            onClearSearch={() => setSearch('')}
            selectedCollectionId={selectedCollectionId}
            onSelectCollection={setSelectedCollectionId}
            onOpenDetail={openDetail}
            onToggleCollection={handleToggleCollection}
            onBackToCollections={() => {
              setSelectedCollectionId('')
              navigate('collections')
            }}
          />
        ) : view === 'collections' ? (
          <CollectionsView
            collections={collections}
            items={items}
            appearance={appearance}
            onCreate={async (name, desc) => {
              await handleCreateCollection(name, desc)
            }}
            onDelete={async (id) => {
              await LibraryService.DeleteCollection(id)
              if (selectedCollectionId === id) setSelectedCollectionId('')
              await refreshAll()
            }}
            onOpenCollection={(colId) => {
              setSelectedCollectionId(colId)
              navigate('library')
            }}
          />
        ) : view === 'detail' && selectedItem ? (
          <ItemDetailView
            item={selectedItem}
            collections={collections}
            builtinFormats={builtinFormats}
            statuses={capabilities.statuses}
            maxReviewLength={capabilities.maxReviewLength}
            onBack={() => setView(prevView)}
            onRead={openItemToRead}
            onOpenExternally={openExternally}
            onSaveReview={handleSaveReview}
            onUpdateMetadata={handleUpdateMetadata}
            onPickCover={async () => {
              await LibraryService.PickAndSetCover(selectedItem.id)
              await refreshAll()
              showToast('Cover image updated')
            }}
            onToggleCollection={handleToggleCollection}
            onCreateCollection={handleCreateCollection}
            onDelete={async (item, deleteManagedFile) => {
              await LibraryService.DeleteItem(item.id, deleteManagedFile)
              await refreshAll()
              showToast(`Removed "${item.title}"`)
              setView(prevView)
            }}
          />
        ) : view === 'profile' ? (
          <ProfileView
            profile={profile}
            stats={stats}
            items={items}
            onUpdateProfile={async (name, bio) => {
              const updated = await ProfileService.UpdateProfile(name, bio)
              setProfile(updated)
            }}
            onPickAvatar={async () => {
              const updated = await ProfileService.PickAndSetAvatar()
              setProfile(updated)
            }}
            onClearAvatar={async () => {
              const updated = await ProfileService.ClearAvatar()
              setProfile(updated)
            }}
            onExportBackup={() => ProfileService.ExportBackupWithDialog()}
            onImportBackup={async () => {
              const count = await ProfileService.ImportBackupWithDialog()
              await refreshAll()
              return count
            }}
            onOpenDetail={openDetail}
          />
        ) : view === 'settings' ? (
          <SettingsView
            settings={settings}
            appearance={appearance}
            supportedFormats={capabilities.supportedFormats}
            watchedFolders={watchedFolders}
            onSaveSetting={handleSaveSetting}
            onUpdateAppearance={handleUpdateAppearance}
            onUploadBrandIcon={handleUploadBrandIcon}
            onClearBrandIcon={handleClearBrandIcon}
            onAddWatchedFolder={async () => {
              const res = await LibraryService.PickAndAddWatchedFolder()
              await refreshAll()
              if (res.added > 0 || res.skipped > 0) {
                showToast(`Folder scanned: ${res.added} added, ${res.skipped} existing`)
              }
            }}
            onRemoveWatchedFolder={async (id) => {
              await LibraryService.RemoveWatchedFolder(id)
              await refreshAll()
            }}
            onRescanAll={async () => {
              await handleRescanAll()
            }}
          />
        ) : (
          <HomeView
            items={items}
            collections={collections}
            builtinFormats={builtinFormats}
            appearance={appearance}
            onOpenDetail={openDetail}
            onRead={openItemToRead}
            onOpenImport={() => setImportOpen(true)}
            onViewAllLibrary={() => navigate('library')}
            onToggleCollection={handleToggleCollection}
            onCreateCollection={handleCreateCollection}
          />
        )}
      </main>

      {/* Import Modal */}
      <ImportModal
        open={importOpen}
        defaultCopyToManaged={settings.default_import_mode === 'managed'}
        onClose={() => setImportOpen(false)}
        onPickFiles={async (copyToManaged) => {
          const res = await LibraryService.PickAndImportFiles(copyToManaged)
          await refreshAll()
          return res
        }}
        onAddWatchedFolder={async () => {
          const res = await LibraryService.PickAndAddWatchedFolder()
          await refreshAll()
          return res
        }}
        onScanAll={handleRescanAll}
      />

      {/* Quick-Access Overlay */}
      <QuickMenu
        open={quickMenuOpen}
        stats={stats}
        onClose={() => setQuickMenuOpen(false)}
        onNavigate={navigate}
        onOpenImport={() => setImportOpen(true)}
        onRescan={() => void handleRescanAll()}
      />

      {/* Fullscreen Built-in Reader */}
      {readingItem && (
        <ReaderShell
          item={readingItem}
          prefs={readerPrefs}
          onUpdatePrefs={(next) => void updateReaderPrefs(next)}
          onSaveProgress={(loc, pct, pageCount) => {
            void LibraryService
              .SaveReaderProgress(readingItem.id, loc, pct, pageCount ?? 0)
              .then(() => {
                setItems((prev) =>
                  prev.map((x) =>
                    x.id === readingItem.id
                      ? {
                          ...x,
                          progressLoc: loc,
                          progressPct: pct,
                          pageCount: pageCount && pageCount > 0 ? pageCount : x.pageCount,
                        }
                      : x,
                  ),
                )
              })
          }}
          onBackfillCover={(dataUrl, ext) => {
            void LibraryService
              .SaveCoverBase64(readingItem.id, dataUrl, ext)
              .then((updated) => {
                setItems((prev) =>
                  prev.map((x) => (x.id === updated.id ? updated : x)),
                )
              })
          }}
          onOpenExternally={() => void openExternally(readingItem)}
          onClose={() => {
            setReadingItemId(null)
            void refreshAll()
          }}
        />
      )}

      {/* Drag-and-drop overlay */}
      {draggingFile && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center border-4 border-dashed border-[var(--steam-accent)] bg-[var(--steam-bg)]/85 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 text-center">
            <BookPlus className="h-12 w-12 text-[var(--steam-accent)]" />
            <p className="text-xl font-bold text-white">Drop books to import</p>
            <p className="text-sm text-[#93a4b8]">
              Uses your default mode:{' '}
              {settings.default_import_mode === 'managed'
                ? 'Copy to library'
                : 'Reference in-place'}
            </p>
          </div>
        </div>
      )}

      {/* Toast notification */}
      {toast && (
        <div
          className={`fixed right-4 bottom-4 left-4 z-50 rounded-xl border px-4 py-2.5 text-sm shadow-2xl backdrop-blur-md sm:right-5 sm:bottom-5 sm:left-auto sm:max-w-sm ${
            toast.tone === 'error'
              ? 'border-rose-500/50 bg-rose-950/90 text-rose-100'
              : 'border-[var(--steam-accent)] bg-[var(--steam-bg-elevated)]/95 text-[#e6edf5]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  )
}
