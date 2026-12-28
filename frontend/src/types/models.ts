// Domain models mirroring the Go structs in internal/db/models.go.
// Keeping these aligned guarantees clean JSON serialization over Wails v3 bindings.

export type ReadingStatus =
  | 'unstarted'
  | 'reading'
  | 'finished'
  | 'reference'
  | 'dropped'

export type StorageMode = 'reference' | 'managed'

/** Formats supported inside LibraryOS's built-in reader (foliate-js, pdf.js, TXT/MD/HTML). */
export const BUILTIN_FORMATS = new Set([
  'epub',
  'pdf',
  'mobi',
  'azw',
  'azw3',
  'kf8',
  'fb2',
  'cbz',
  'txt',
  'md',
  'html',
  'cbt',
  'cbr',
])

export interface Profile {
  id: number
  displayName: string
  bio: string
  avatarPath: string
  avatarUrl: string
  createdAt: string
  updatedAt: string
}

export interface WatchedFolder {
  id: number
  path: string
  label: string
  enabled: boolean
  lastScanned?: string
}

export interface Item {
  id: string
  title: string
  sortTitle: string
  author: string
  description: string
  language: string
  publisher: string
  publishedDate: string
  format: string
  mimeType: string
  filePath: string
  storageMode: StorageMode
  fileSize: number
  fileHash: string
  coverPath: string
  coverUrl: string
  pageCount: number
  tags: string[]
  metadataJson: string
  missing: boolean
  status: ReadingStatus
  progressPct: number
  progressLoc: string
  rating: number | null
  reviewText: string
  reviewUpdated?: string
  lastOpenedAt?: string
  addedAt: string
  updatedAt: string
  collectionIds: string[]
}

export interface Collection {
  id: string
  name: string
  description: string
  sortOrder: number
  itemCount: number
  createdAt: string
}

export interface ItemQuery {
  search?: string
  format?: string
  status?: string
  collectionId?: string
  minRating?: number
  sortBy?: 'title' | 'author' | 'added' | 'opened' | 'rating' | 'size'
  sortDir?: 'asc' | 'desc'
  limit?: number
  offset?: number
}

export interface ImportResult {
  added: number
  skipped: number
  missing: number
  errors: string[]
  itemIds: string[]
}

export interface ReadingStats {
  totalItems: number
  readingCount: number
  finishedCount: number
  ratedCount: number
  reviewedCount: number
  averageRating: number
  byFormat: Record<string, number>
  totalBytes: number
}

export interface UpdateMetadataInput {
  id: string
  title: string
  author: string
  description: string
  language: string
  publisher: string
  publishedDate: string
  tags: string[]
}

export interface ReviewInput {
  itemId: string
  rating: number | null
  reviewText: string
  status: ReadingStatus
}

export type AppView =
  | 'home'
  | 'library'
  | 'collections'
  | 'detail'
  | 'profile'
  | 'settings'

export type ReaderTheme = 'dark' | 'sepia' | 'light'

export interface ReaderPrefs {
  theme: ReaderTheme
  fontSize: number
  lineHeight: number
  fontFamily: 'serif' | 'sans'
}
