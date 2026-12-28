// Minimal ambient declarations for foliate-js's native ESM modules so
// TypeScript strict mode passes without needing third-party @types packages.

declare module 'foliate-js/view.js' {
  export interface FoliateTocItem {
    label: string
    href: string
    subitems?: FoliateTocItem[]
  }

  export interface FoliateMetadata {
    title?: string | Record<string, string>
    author?: Array<{ name?: string | Record<string, string> }> | string
    description?: string
    publisher?: string
    published?: string
    language?: string | string[]
  }

  export interface FoliateBook {
    toc?: FoliateTocItem[]
    metadata?: FoliateMetadata
    getCover?: () => Promise<Blob | null>
    destroy?: () => void
  }

  export interface FoliateViewElement extends HTMLElement {
    book?: FoliateBook
    renderer?: {
      setStyles?: (css: string) => void
      setAttribute?: (name: string, value: string) => void
    }
    open: (book: File | Blob | string | FoliateBook) => Promise<void>
    init: (opts: { lastLocation?: string; showTextStart?: boolean }) => Promise<void>
    goTo: (target: string | number | { fraction: number }) => Promise<unknown>
    prev: (distance?: number) => Promise<void>
    next: (distance?: number) => Promise<void>
    close: () => void
  }
}

declare module 'foliate-js/comic-book.js' {
  import type { FoliateBook } from 'foliate-js/view.js'

  export interface ComicLoader {
    entries: Array<{ filename: string }>
    loadBlob: (name: string) => Promise<Blob>
    getSize: (name: string) => number
    getComment: () => Promise<string>
  }

  export function makeComicBook(
    loader: ComicLoader,
    file: File,
  ): Promise<FoliateBook>
}
