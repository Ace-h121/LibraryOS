// Thin typed wrapper over Wails v3's runtime RPC bridge (`window.wails.Call.ByName`).
//
// How this works:
// 1. In `main.go`, we register three Go services via `application.NewService(...)`:
//    - libraryos/internal/library.Service
//    - libraryos/internal/profile.Service
//    - libraryos/internal/settings.Service
// 2. Wails v3 serves `/wails/runtime.js`, which attaches `window.wails.Call` and
//    `window.wails.Events` to the window at runtime.
// 3. All book file bytes and cover art are streamed separately over `/local/book/{id}`,
//    `/local/cover/{id}`, and `/local/avatar` so large PDFs/EPUBs never go through JSON IPC.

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

interface WailsRuntime {
  Call: {
    ByName: <T = unknown>(methodName: string, ...args: unknown[]) => Promise<T>
  }
  Events: {
    On: (eventName: string, callback: (ev: { data: unknown }) => void) => () => void
  }
  Window?: {
    ToggleFullscreen: () => Promise<void>
    Fullscreen?: () => Promise<void>
    UnFullscreen?: () => Promise<void>
    IsFullscreen: () => Promise<boolean>
  }
  Application?: {
    Quit: () => Promise<void>
  }
  // Present on Android's Java @JavascriptInterface host object (`WailsJSBridge`).
  invokeAsync?: (callbackID: string, payload: string) => void
}

declare global {
  interface Window {
    wails?: WailsRuntime
    __libraryosWails?: WailsRuntime
    __libraryosHandleBack?: () => boolean
  }
}

/** Returns true when running inside Wails v3's Android WebView host. */
export function isAndroidPlatform(): boolean {
  return typeof window !== 'undefined' && typeof window.wails?.invokeAsync === 'function'
}

const LIB_SVC = 'libraryos/internal/library.Service'
const PROFILE_SVC = 'libraryos/internal/profile.Service'
const SETTINGS_SVC = 'libraryos/internal/settings.Service'

function getRuntime(): WailsRuntime | undefined {
  return window.__libraryosWails ?? window.wails
}

function call<T>(service: string, method: string, ...args: unknown[]): Promise<T> {
  const rt = getRuntime()
  if (!rt?.Call?.ByName) {
    return Promise.reject(
      new Error(`Wails runtime unavailable while calling ${service}.${method}`),
    )
  }
  return rt.Call.ByName<T>(`${service}.${method}`, ...args)
}

/**
 * Subscribe to a Wails backend event (such as `library:files-imported` after drag-and-drop).
 * Returns an unsubscribe function safe to call inside a React `useEffect` cleanup.
 */
export function onWailsEvent<T = unknown>(
  eventName: string,
  handler: (data: T) => void,
): () => void {
  const rt = getRuntime()
  if (!rt?.Events?.On) {
    return () => {}
  }
  return rt.Events.On(eventName, (ev) => {
    handler(ev.data as T)
  })
}

// ---------------------------------------------------------------------------
// Library Service
// ---------------------------------------------------------------------------

export const libraryApi = {
  listItems: (query: ItemQuery = {}) => call<Item[]>(LIB_SVC, 'ListItems', query),
  getItem: (id: string) => call<Item>(LIB_SVC, 'GetItem', id),
  pickAndImportFiles: (copyToManaged: boolean) =>
    call<ImportResult>(LIB_SVC, 'PickAndImportFiles', copyToManaged),
  importFiles: (filePaths: string[], copyToManaged: boolean) =>
    call<ImportResult>(LIB_SVC, 'ImportFiles', filePaths, copyToManaged),
  pickAndAddWatchedFolder: () =>
    call<ImportResult>(LIB_SVC, 'PickAndAddWatchedFolder'),
  addWatchedFolder: (folderPath: string) =>
    call<ImportResult>(LIB_SVC, 'AddWatchedFolder', folderPath),
  listWatchedFolders: () => call<WatchedFolder[]>(LIB_SVC, 'ListWatchedFolders'),
  removeWatchedFolder: (id: number) =>
    call<void>(LIB_SVC, 'RemoveWatchedFolder', id),
  scanAllWatchedFolders: () =>
    call<ImportResult>(LIB_SVC, 'ScanAllWatchedFolders'),
  updateMetadata: (input: UpdateMetadataInput) =>
    call<Item>(LIB_SVC, 'UpdateMetadata', input),
  saveCoverBase64: (itemId: string, base64Data: string, ext: string) =>
    call<Item>(LIB_SVC, 'SaveCoverBase64', itemId, base64Data, ext),
  pickAndSetCover: (itemId: string) => call<Item>(LIB_SVC, 'PickAndSetCover', itemId),
  deleteItem: (id: string, deleteManagedFile: boolean) =>
    call<void>(LIB_SVC, 'DeleteItem', id, deleteManagedFile),
  markOpened: (id: string) => call<Item>(LIB_SVC, 'MarkOpened', id),
  openExternally: (id: string) => call<void>(LIB_SVC, 'OpenExternally', id),
  saveReaderProgress: (
    id: string,
    location: string,
    pct: number,
    pageCount = 0,
  ) => call<void>(LIB_SVC, 'SaveReaderProgress', id, location, pct, pageCount),

  // Collections
  listCollections: () => call<Collection[]>(LIB_SVC, 'ListCollections'),
  createCollection: (name: string, description = '') =>
    call<Collection>(LIB_SVC, 'CreateCollection', name, description),
  updateCollection: (id: string, name: string, description: string) =>
    call<void>(LIB_SVC, 'UpdateCollection', id, name, description),
  deleteCollection: (id: string) => call<void>(LIB_SVC, 'DeleteCollection', id),
  setItemCollections: (itemId: string, collectionIds: string[]) =>
    call<void>(LIB_SVC, 'SetItemCollections', itemId, collectionIds),
  toggleItemCollection: (itemId: string, collectionId: string) =>
    call<boolean>(LIB_SVC, 'ToggleItemCollection', itemId, collectionId),
}

// ---------------------------------------------------------------------------
// Profile & Review Service
// ---------------------------------------------------------------------------

export const profileApi = {
  getProfile: () => call<Profile>(PROFILE_SVC, 'GetProfile'),
  updateProfile: (displayName: string, bio: string) =>
    call<Profile>(PROFILE_SVC, 'UpdateProfile', displayName, bio),
  pickAndSetAvatar: () => call<Profile>(PROFILE_SVC, 'PickAndSetAvatar'),
  clearAvatar: () => call<Profile>(PROFILE_SVC, 'ClearAvatar'),
  saveReview: (input: ReviewInput) => call<void>(PROFILE_SVC, 'SaveReview', input),
  getStats: () => call<ReadingStats>(PROFILE_SVC, 'GetStats'),
  exportBackupWithDialog: () =>
    call<string>(PROFILE_SVC, 'ExportBackupWithDialog'),
  importBackupWithDialog: () =>
    call<number>(PROFILE_SVC, 'ImportBackupWithDialog'),
}

// ---------------------------------------------------------------------------
// Settings Service
// ---------------------------------------------------------------------------

export const settingsApi = {
  getAll: () => call<Record<string, string>>(SETTINGS_SVC, 'GetAll'),
  get: (key: string) => call<string>(SETTINGS_SVC, 'Get', key),
  set: (key: string, value: string) => call<void>(SETTINGS_SVC, 'Set', key, value),
  setMany: (values: Record<string, string>) =>
    call<void>(SETTINGS_SVC, 'SetMany', values),
  pickAndSetBrandIcon: () =>
    call<Record<string, string>>(SETTINGS_SVC, 'PickAndSetBrandIcon'),
  clearBrandIcon: (fallbackKind: string) =>
    call<Record<string, string>>(SETTINGS_SVC, 'ClearBrandIcon', fallbackKind),
}

// ---------------------------------------------------------------------------
// Native Window Controls (Wails v3 runtime)
// ---------------------------------------------------------------------------

export const windowApi = {
  isFullscreen: async (): Promise<boolean> => {
    if (document.fullscreenEnabled) {
      return Boolean(document.fullscreenElement)
    }
    const rt = getRuntime()
    if (rt?.Window?.IsFullscreen) {
      return rt.Window.IsFullscreen()
    }
    return false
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
    const rt = getRuntime()
    if (rt?.Window?.ToggleFullscreen) {
      const before = rt.Window.IsFullscreen
        ? await rt.Window.IsFullscreen()
        : false
      await rt.Window.ToggleFullscreen()
      return !before
    }
    return false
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
    const rt = getRuntime()
    if (rt?.Application?.Quit) {
      await rt.Application.Quit()
    } else {
      window.close()
    }
  },
}
