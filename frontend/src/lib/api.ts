// Typed wrapper over the official Wails v3 generated bindings (`frontend/bindings/`)
// and `@wailsio/runtime`.
//
// After changing exported methods or structs on any Go service, regenerate bindings:
//   wails3 generate bindings -ts -clean=true -d frontend/bindings
//
// Note: Book file bytes, comic pages, covers, avatars, and brand icons are streamed
// separately over `/local/*` HTTP routes so large binary files never cross JSON IPC.

import { Application, Events, Window } from '@wailsio/runtime'
import { ItemQuery as GeneratedItemQuery } from '../../bindings/libraryos/internal/db/models.js'
import { UpdateMetadataInput as GeneratedUpdateMetadataInput } from '../../bindings/libraryos/internal/library/models.js'
import * as LibraryBindings from '../../bindings/libraryos/internal/library/service.js'
import { ReviewInput as GeneratedReviewInput } from '../../bindings/libraryos/internal/profile/models.js'
import * as ProfileBindings from '../../bindings/libraryos/internal/profile/service.js'
import * as SettingsBindings from '../../bindings/libraryos/internal/settings/service.js'
import type {
  Collection,
  ImportResult,
  Item,
  ItemQuery,
  Profile,
  ReadingStats,
  ReviewInput,
  UpdateMetadataInput,
  WatchedFolder,
} from '../types/models'

declare global {
  interface Window {
    __libraryosHandleBack?: () => boolean
  }
}

/** Returns true when running inside Wails v3's Android WebView host. */
export function isAndroidPlatform(): boolean {
  const w = window as unknown as { wails?: { invokeAsync?: unknown } }
  return typeof window !== 'undefined' && typeof w.wails?.invokeAsync === 'function'
}

/**
 * Subscribe to a Wails backend event (such as `library:files-imported` after drag-and-drop).
 * Returns an unsubscribe function safe to call inside a React `useEffect` cleanup.
 */
export function onWailsEvent<T = unknown>(
  eventName: string,
  handler: (data: T) => void,
): () => void {
  return Events.On(eventName, (ev) => {
    handler(ev.data as T)
  })
}

function normalizeMap(raw: { [key: string]: string | undefined } | null | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!raw) return out
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string') out[k] = v
  }
  return out
}

// ---------------------------------------------------------------------------
// Library Service
// ---------------------------------------------------------------------------

export const libraryApi = {
  listItems: (query: ItemQuery = {}) =>
    LibraryBindings.ListItems(new GeneratedItemQuery(query)) as Promise<Item[]>,
  getItem: (id: string) => LibraryBindings.GetItem(id) as Promise<Item>,
  pickAndImportFiles: (copyToManaged: boolean) =>
    LibraryBindings.PickAndImportFiles(copyToManaged) as Promise<ImportResult>,
  importFiles: (filePaths: string[], copyToManaged: boolean) =>
    LibraryBindings.ImportFiles(filePaths, copyToManaged) as Promise<ImportResult>,
  pickAndAddWatchedFolder: () =>
    LibraryBindings.PickAndAddWatchedFolder() as Promise<ImportResult>,
  addWatchedFolder: (folderPath: string) =>
    LibraryBindings.AddWatchedFolder(folderPath) as Promise<ImportResult>,
  listWatchedFolders: () =>
    LibraryBindings.ListWatchedFolders() as Promise<WatchedFolder[]>,
  removeWatchedFolder: (id: number) =>
    LibraryBindings.RemoveWatchedFolder(id) as Promise<void>,
  scanAllWatchedFolders: () =>
    LibraryBindings.ScanAllWatchedFolders() as Promise<ImportResult>,
  updateMetadata: (input: UpdateMetadataInput) =>
    LibraryBindings.UpdateMetadata(
      new GeneratedUpdateMetadataInput(input),
    ) as Promise<Item>,
  saveCoverBase64: (itemId: string, base64Data: string, ext: string) =>
    LibraryBindings.SaveCoverBase64(itemId, base64Data, ext) as Promise<Item>,
  pickAndSetCover: (itemId: string) =>
    LibraryBindings.PickAndSetCover(itemId) as Promise<Item>,
  deleteItem: (id: string, deleteManagedFile: boolean) =>
    LibraryBindings.DeleteItem(id, deleteManagedFile) as Promise<void>,
  markOpened: (id: string) => LibraryBindings.MarkOpened(id) as Promise<Item>,
  openExternally: (id: string) =>
    LibraryBindings.OpenExternally(id) as Promise<void>,
  saveReaderProgress: (
    id: string,
    location: string,
    pct: number,
    pageCount = 0,
  ) =>
    LibraryBindings.SaveReaderProgress(id, location, pct, pageCount) as Promise<void>,

  // Collections
  listCollections: () =>
    LibraryBindings.ListCollections() as Promise<Collection[]>,
  createCollection: (name: string, description = '') =>
    LibraryBindings.CreateCollection(name, description) as Promise<Collection>,
  updateCollection: (id: string, name: string, description: string) =>
    LibraryBindings.UpdateCollection(id, name, description) as Promise<void>,
  deleteCollection: (id: string) =>
    LibraryBindings.DeleteCollection(id) as Promise<void>,
  setItemCollections: (itemId: string, collectionIds: string[]) =>
    LibraryBindings.SetItemCollections(itemId, collectionIds) as Promise<void>,
  toggleItemCollection: (itemId: string, collectionId: string) =>
    LibraryBindings.ToggleItemCollection(itemId, collectionId) as Promise<boolean>,
}

// ---------------------------------------------------------------------------
// Profile & Review Service
// ---------------------------------------------------------------------------

export const profileApi = {
  getProfile: () => ProfileBindings.GetProfile() as Promise<Profile>,
  updateProfile: (displayName: string, bio: string) =>
    ProfileBindings.UpdateProfile(displayName, bio) as Promise<Profile>,
  pickAndSetAvatar: () =>
    ProfileBindings.PickAndSetAvatar() as Promise<Profile>,
  clearAvatar: () => ProfileBindings.ClearAvatar() as Promise<Profile>,
  saveReview: (input: ReviewInput) =>
    ProfileBindings.SaveReview(new GeneratedReviewInput(input)) as Promise<void>,
  getStats: () => ProfileBindings.GetStats() as Promise<ReadingStats>,
  exportBackupWithDialog: () =>
    ProfileBindings.ExportBackupWithDialog() as Promise<string>,
  importBackupWithDialog: () =>
    ProfileBindings.ImportBackupWithDialog() as Promise<number>,
}

// ---------------------------------------------------------------------------
// Settings Service
// ---------------------------------------------------------------------------

export const settingsApi = {
  getAll: () => SettingsBindings.GetAll().then(normalizeMap),
  get: (key: string) => SettingsBindings.Get(key) as Promise<string>,
  set: (key: string, value: string) =>
    SettingsBindings.Set(key, value) as Promise<void>,
  setMany: (values: Record<string, string>) =>
    SettingsBindings.SetMany(values) as Promise<void>,
  pickAndSetBrandIcon: () =>
    SettingsBindings.PickAndSetBrandIcon().then(normalizeMap),
  clearBrandIcon: (fallbackKind: string) =>
    SettingsBindings.ClearBrandIcon(fallbackKind).then(normalizeMap),
}

// ---------------------------------------------------------------------------
// Native Window Controls (@wailsio/runtime)
// ---------------------------------------------------------------------------

export const windowApi = {
  isFullscreen: async (): Promise<boolean> => {
    if (document.fullscreenEnabled) {
      return Boolean(document.fullscreenElement)
    }
    return Window.IsFullscreen()
  },
  toggleFullscreen: async (): Promise<boolean> => {
    // Prefer the standard Fullscreen API: on Linux Wayland + GTK4, Wails v3.2.0's
    // ToggleFullscreen/UnFullscreen both gate on gtk_window_is_fullscreen(), which
    // can fail to exit fullscreen reliably on some compositors.
    if (document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === 'function') {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
        return false
      }
      await document.documentElement.requestFullscreen()
      return true
    }
    const before = await Window.IsFullscreen()
    await Window.ToggleFullscreen()
    return !before
  },
  /** Subscribe to fullscreen state changes across WebKit/browser and Wails events. */
  onFullscreenChange: (handler: (isFullscreen: boolean) => void): (() => void) => {
    const onDomChange = () => handler(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onDomChange)
    const offEnter = onWailsEvent('common:WindowFullscreen', () => handler(true))
    const offExit = onWailsEvent('common:WindowUnFullscreen', () => handler(false))
    return () => {
      document.removeEventListener('fullscreenchange', onDomChange)
      offEnter()
      offExit()
    }
  },
  quitApp: async (): Promise<void> => {
    await Application.Quit()
  },
}
