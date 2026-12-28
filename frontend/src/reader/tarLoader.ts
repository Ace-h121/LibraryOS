import type { ComicLoader } from 'foliate-js/comic-book.js'

interface TarEntry {
  offset: number
  size: number
}

const BLOCK_SIZE = 512
const textDecoder = new TextDecoder('utf-8')

/**
 * Lightweight zero-dependency POSIX/USTAR `.tar` loader conforming to
 * `foliate-js/comic-book.js`'s `makeComicBook()` interface.
 *
 * Indexes entry byte offsets without copying image data upfront; individual
 * pages are sliced lazily on demand inside `loadBlob()`.
 */
export async function makeTarLoader(file: File): Promise<ComicLoader> {
  const buf = await file.arrayBuffer()
  const bytes = new Uint8Array(buf)
  const index = new Map<string, TarEntry>()

  let pos = 0
  while (pos + BLOCK_SIZE <= bytes.length) {
    const header = bytes.subarray(pos, pos + BLOCK_SIZE)

    // Two (or even one) all-zero header blocks mark the end of a tar archive.
    if (isAllZero(header)) break

    const rawName = readCString(header, 0, 100)
    const sizeOctal = readCString(header, 124, 12).trim()
    const typeFlag = header[156]
    const prefix = readCString(header, 345, 155)
    const size = sizeOctal ? Number.parseInt(sizeOctal, 8) : 0

    if (!Number.isFinite(size) || size < 0) {
      throw new Error(`Invalid tar entry size for "${rawName}"`)
    }

    const dataOffset = pos + BLOCK_SIZE
    const nextPos = dataOffset + Math.ceil(size / BLOCK_SIZE) * BLOCK_SIZE

    // Type flag 0 / '\0' represents a regular file (skip dirs, symlinks, PAX headers).
    const isRegularFile = typeFlag === 0 || typeFlag === 0x30 /* '0' */
    if (isRegularFile && rawName && dataOffset + size <= bytes.length) {
      const fullName = prefix ? `${prefix}/${rawName}` : rawName
      const base = fullName.split('/').pop() ?? fullName

      // Skip macOS metadata files and hidden dotfiles (matches backend cbt.go).
      if (!base.startsWith('.') && !fullName.includes('__MACOSX')) {
        // comic-book.js checks extensions case-sensitively (`.endsWith('.jpg')`),
        // so normalize the extension suffix to lowercase for matching.
        const key = normalizeExtLower(fullName)
        index.set(key, { offset: dataOffset, size })
      }
    }

    pos = nextPos
  }

  return {
    entries: Array.from(index.keys(), (filename) => ({ filename })),
    loadBlob: async (name: string) => {
      const entry = index.get(name)
      if (!entry) {
        throw new Error(`Tar entry not found: ${name}`)
      }
      return new Blob([buf.slice(entry.offset, entry.offset + entry.size)], {
        type: mimeFromExt(name),
      })
    },
    getSize: (name: string) => index.get(name)?.size ?? 0,
    getComment: async () => '',
  }
}

function isAllZero(block: Uint8Array): boolean {
  for (let i = 0; i < block.length; i++) {
    if (block[i] !== 0) return false
  }
  return true
}

function readCString(block: Uint8Array, start: number, length: number): string {
  const end = Math.min(start + length, block.length)
  let nul = end
  for (let i = start; i < end; i++) {
    if (block[i] === 0) {
      nul = i
      break
    }
  }
  return textDecoder.decode(block.subarray(start, nul))
}

function normalizeExtLower(name: string): string {
  const dot = name.lastIndexOf('.')
  if (dot <= name.lastIndexOf('/')) return name
  return name.slice(0, dot) + name.slice(dot).toLowerCase()
}

function mimeFromExt(name: string): string {
  const lower = name.toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.gif')) return 'image/gif'
  if (lower.endsWith('.svg')) return 'image/svg+xml'
  if (lower.endsWith('.avif')) return 'image/avif'
  if (lower.endsWith('.bmp')) return 'image/bmp'
  return 'image/jpeg'
}
