// UI-only types plus re-exports of the official Wails-generated Go models.
//
// Do NOT duplicate Go structs here — edit the Go struct and regenerate bindings:
//   wails3 generate bindings -ts -clean=true -d frontend/bindings

export {
  AppCapabilities,
  Collection,
  ImportResult,
  Item,
  ItemQuery,
  Profile,
  ReadingStats,
  WatchedFolder,
} from '../../bindings/libraryos/internal/db/models.js'

export { UpdateMetadataInput } from '../../bindings/libraryos/internal/library/models.js'
export { ReviewInput } from '../../bindings/libraryos/internal/profile/models.js'

export type ReadingStatus =
  | 'unstarted'
  | 'reading'
  | 'finished'
  | 'reference'
  | 'dropped'

export type StorageMode = 'reference' | 'managed'

export type AppView =
  | 'home'
  | 'library'
  | 'collections'
  | 'detail'
  | 'profile'
  | 'settings'

export type ReaderTheme = 'dark' | 'sepia' | 'light'

export type ReaderFontFamily = 'serif' | 'sans' | 'dyslexic'

export interface ReaderPrefs {
  theme: ReaderTheme
  fontSize: number
  lineHeight: number
  fontFamily: ReaderFontFamily
}
