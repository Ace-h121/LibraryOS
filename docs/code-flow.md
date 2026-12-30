# Code Flow Guide (Backend & Frontend)

This guide walks through how **LibraryOS** executes end-to-end — starting with real user flows, then giving a complete **backend function map** and a **backend-dev-friendly tour of the frontend**.

---

## 1. End-to-End Flows

### A. App Startup & Runtime Bridge

```mermaid
sequenceDiagram
    participant OS as Desktop OS
    participant Go as main.go (Wails v3)
    participant DB as SQLite (library.db)
    participant WV as WebView (main.tsx)
    participant App as App.tsx

    OS->>Go: Launch binary
    Go->>Go: paths.Resolve("") creates data dirs
    Go->>DB: db.Open() enables WAL + runs schemaV1
    Go->>Go: Wire MediaHandler + Settings/Library/Profile services
    Go->>Go: application.New() serves frontend/dist
    Go->>WV: Open 1280x800 dark window (#0e141b)
    WV->>WV: Bundles @wailsio/runtime + generated frontend/bindings/
    WV->>App: Mount React root
    App->>Go: Promise.all([listItems, listCollections, getProfile, getStats, getAll, listWatchedFolders])
    Go-->>App: JSON snapshots
    App->>WV: applyAppearanceToDOM(appearance) sets --steam-* CSS vars
```

### B. Importing a Book (Picker, Watched Folder, or Drag-and-Drop)

```mermaid
sequenceDiagram
    participant User
    participant UI as ImportModal / OS Drop
    participant Go as library.Service
    participant Imp as library.ImportFile
    participant Meta as metadata.Extract
    participant DB as SQLite + Disk

    User->>UI: Pick files / watch folder / drop files
    UI->>Go: PickAndImportFiles(copyToManaged) or WindowFilesDropped event
    Go->>Imp: ImportFile(conn, booksDir, coversDir, srcPath, copyToManaged)
    Imp->>Meta: PartialSHA256(srcPath) (size + first/last 1 MiB)
    Imp->>DB: Dedupe check by file_path or file_hash
    alt Already exists
        Imp->>DB: Clear missing=0, return skipped=true
    else New book
        opt copyToManaged == true
            Imp->>DB: Copy into AppData/books/{id8}-{safeName}
        end
        Imp->>Meta: Extract(targetPath) (EPUB / CBZ / CBT / CBR / Audio / TXT / MD / HTML)
        opt Cover found
            Imp->>DB: SaveManagedImage -> AppData/covers/{id}.{ext}
        end
        Imp->>DB: INSERT INTO items (...)
    end
    Go-->>UI: ImportResult { added, skipped, missing, errors, itemIds }
    UI->>App: refreshAll() reloads catalog & stats
```

### C. Opening & Reading a Book (Streaming + Progress Save)

```mermaid
sequenceDiagram
    participant User
    participant App as App.tsx
    participant Shell as ReaderShell.tsx
    participant Engine as Foliate / PDF / Text / Audio Reader
    participant MW as server/media.go
    participant Go as library.Service

    User->>App: Click "Read Now" / "Resume"
    App->>Go: MarkOpened(id) (sets last_opened_at, unstarted -> reading)
    App->>Shell: Mount fullscreen overlay
    Shell->>Engine: Render matching format engine
    Engine->>MW: GET /local/book/{id} (supports HTTP Range)
    MW->>Go: Lookup file_path by id in SQLite
    MW-->>Engine: Stream bytes via http.ServeContent
    Note over Engine: foliate-js forwards ArrowLeft/ArrowRight/Esc/F11<br/>out of each chapter iframe on the `load` event
    Engine->>Shell: onProgress(loc, pct, pageCount)
    Shell->>Go: SaveReaderProgress (debounced 1.2s + flushed on close)
```

---

## 2. Backend Function Reference (`main.go` & `internal/`)

All backend code lives in small, single-purpose Go packages. None of the `internal/` packages depend on Wails or a GUI, so every service can be tested headlessly.

### `main.go` — App Wiring & Entry Point
| Function | Location | What it does |
| :--- | :--- | :--- |
| `main()` | `main.go` | Resolves data dirs, opens SQLite, constructs `MediaHandler`, starts a loopback-only `127.0.0.1:0` HTTP listener for `<audio>` Range streaming (registered via `librarySvc.SetMediaBaseURL`), wires the three Wails-bound services (`settings`, `library`, `profile`), enables `BundledAssetFileServer` (serving `frontend/dist`), creates the dark window, and handles `WindowFilesDropped`. |
| `pickSingleFile(...)` | `main.go` | Shared helper wrapping `app.Dialog.OpenFile()` for single-file pickers (brand icon, book cover, avatar, backup import). |

### `internal/paths` — Cross-OS Data Directories
| Function | File | What it does |
| :--- | :--- | :--- |
| `Resolve(overrideRoot)` | `paths.go` | Computes and creates `Root`, `DBPath` (`library.db`), `Covers`, `Books`, and `Avatar` directories. Passing a temp dir isolates unit tests. |
| `userDataRoot()` | `paths.go` | Picks `$XDG_DATA_HOME` / `~/.local/share` on Linux, or `os.UserConfigDir()` on macOS/Windows. |

### `internal/db` — SQLite & Shared Models
| Function / Symbol | File | What it does |
| :--- | :--- | :--- |
| `Open(dbPath)` | `db.go` | Opens pure-Go SQLite (`modernc.org/sqlite`), sets `SetMaxOpenConns(1)` to prevent lock contention, applies `WAL` / `foreign_keys` / `busy_timeout` / `synchronous` pragmas, and runs `migrate()`. |
| `migrate(conn)` | `migrations.go` | Executes idempotent `schemaV1` creating `profile`, `watched_folders`, `items`, `collections`, `collection_items`, `settings`, indexes, and default rows. |
| `(*Item).PopulateURLs()` | `models.go` | Sets `CoverURL = "/local/cover/" + ID` when a cover image is cached. |
| `(*Profile).PopulateURLs()` | `models.go` | Sets `AvatarURL = "/local/avatar"` when a custom avatar exists. |

### `internal/metadata` — Format Detection, Covers & Hashing
| Function | File | What it does |
| :--- | :--- | :--- |
| `DetectFormat(path)` | `extract.go` | Maps file extensions (including `.fb2.zip`) to normalized format strings and MIME types. |
| `Extract(path)` | `extract.go` | Dispatches to `extractEPUB`, `extractCBZ`, `extractCBT`, `extractCBR`, `ExtractAudio`, or `extractText`; falls back gracefully to `TitleFromFilename` so corrupted/minimal metadata never blocks import. |
| `BuiltinFormats()` / `SupportedFormats()` / `SupportedFileFilterPattern()` | `extract.go` | Single-source-of-truth helpers feeding `main.go`'s OS file picker filter and `LibraryService.GetCapabilities()`. |
| `TitleFromFilename(path)` | `extract.go` | Strips extensions and replaces `_`/`.` separators with spaces for clean fallback titles. |
| `SortTitle(title)` | `extract.go` | Lowercases and strips leading English articles (`the`, `a`, `an`) for natural alphabetical sorting. |
| `SaveCover(coversDir, id, data, ext)` | `extract.go` | Thin wrapper around `SaveManagedImage` for new item covers. |
| `SaveManagedImage(dir, name, data, ext, oldPath)` | `extract.go` | Writes image bytes under `{name}{ext}` (normalized) and deletes `oldPath` if its extension/path changed so stale files don't pile up. |
| `NormalizeImageExt(ext)` | `extract.go` | Restricts image extensions to `.jpg`, `.png`, `.webp`, `.gif`, `.svg` (defaults unknown values to `.jpg`). |
| `PartialSHA256(path)` | `extract.go` | Hashes `size + first 1 MiB + last 1 MiB` for fast deduplication even on huge files. |
| `extractEPUB(filePath)` | `epub.go` | Reads `META-INF/container.xml`, parses the `.opf` XML for Dublin Core metadata, finds cover art (OPF3 `cover-image`, OPF2 `<meta name="cover">`, or filename heuristic). |
| `stripSimpleHTML(s)` | `epub.go` | Removes HTML tags, runs stdlib `html.UnescapeString`, and collapses whitespace. |
| `extractCBZ(filePath)` | `cbz.go` | Counts non-hidden image entries inside a ZIP comic archive and extracts the first alphabetically sorted image as the cover. |
| `extractCBT(filePath)` | `cbt.go` | Streams a `.tar` comic archive via `archive/tar`, counting regular image entries and extracting the first alphabetically sorted image as the cover. |
| `extractCBR(filePath)` / `ListCBRPages` / `ReadCBRPage` | `cbr.go` | Extracts covers, lists pages, and streams individual page images from `.cbr` archives via `github.com/nwaples/rardecode/v2` with automatic ZIP-magic (`PK\x03\x04`) fallback for misnamed `.cbz` files and lowercase extension normalization for `foliate-js`. |
| `ExtractAudio(filePath)` | `audio.go` | Reads tags, embedded artwork (guarded when empty, preserving tags/chapters if artwork extraction fails), and chapter markers from `.mp3`, `.m4a`, and `.m4b` via `github.com/simonhull/audiometa`. |
| `ListAudioChapters(filepath)` | `chapterHelper.go` | Returns chapter markers (`index`, `title`, `startSec`, `endSec`) in playback order without loading artwork, served over `/local/audio/{id}/chapters`. |
| `extractText(filePath, format)` | `text.go` | Reads the first 64 KiB to extract `<title>` (HTML) or the first `# Heading` (Markdown). |

### `internal/library` — Importing, Scanning, Queries & Bookshelves
| Function | File | What it does |
| :--- | :--- | :--- |
| `ImportFile(...)` | `importer.go` | Computes `PartialSHA256`, skips duplicates (clearing `missing` if a file returned), optionally copies into `books/`, extracts metadata/cover, and inserts the row (rolling back copied files if DB insert fails). |
| `copyIntoManaged(...)` | `importer.go` | Sanitizes the filename, prefixes with the first 8 chars of the UUID to prevent collisions, and streams the copy safely. |
| `ScanFolder(...)` | `scanner.go` | Recursively walks a folder (skipping hidden dotfiles/dirs) and imports supported book formats in-place. |
| `ReconcileMissing(conn)` | `scanner.go` | Checks `os.Stat` on every indexed item, updates the `missing` flag, and verifies `rows.Err()`. |
| `GetCapabilities()` | `service.go` | Returns backend-owned format lists, status order (`db.StatusOrder`), and `db.MaxReviewLength` as a single source of truth for the frontend. |
| `SetMediaBaseURL(url)` / `GetMediaBaseURL()` | `service.go` | Stores and returns the loopback `http://127.0.0.1:<port>` base URL used by `AudioReader.tsx` for reliable HTTP `206` audio streaming on WebKitGTK. |
| `ListItems(q)` | `service.go` | Builds filtered/sorted SQL query (safe `switch` allowlist for sort columns, parameterized `LIMIT`/`OFFSET`) using shared `itemSelectColumns`, then attaches `collectionIds` in one batch query. |
| `GetItem(id)` | `service.go` | Fetches a single item row and its assigned `collectionIds`. |
| `PickAndImportFiles` / `ImportFiles` | `service.go` | Prompts native multi-file dialog and imports the batch, tallying added/skipped/errors. |
| `PickAndAddWatchedFolder` / `AddWatchedFolder` | `service.go` | Registers a directory in `watched_folders` and runs its initial `ScanFolder`. |
| `ListWatchedFolders` / `RemoveWatchedFolder` | `service.go` | Lists or deletes watched folder records (indexed books remain untouched). |
| `ScanAllWatchedFolders()` | `service.go` | Rescans every enabled watched folder and calls `ReconcileMissing`. |
| `UpdateMetadata(in)` | `service.go` | Updates editable title, sort title, author, description, language, publisher, date, and tags. |
| `SaveCoverBase64` / `PickAndSetCover` | `service.go` | Decode base64 (from `pdf.js`/`foliate-js` backfill) or read a user-chosen image and delegate to shared `saveItemCover` (which cleans up stale cover extensions). |
| `DeleteItem(id, deleteManagedFile)` | `service.go` | Removes the SQLite row, deletes the cached cover, and removes the book file only when `deleteManagedFile && storageMode == "managed"`. |
| `MarkOpened(id)` | `service.go` | Updates `last_opened_at` and automatically promotes `unstarted` → `reading`. |
| `OpenExternally(id)` | `service.go` | Looks up optional `external_app_<format>` setting, calls `launcher.OpenExternal`, and marks opened. |
| `SaveReaderProgress(id, loc, pct, pageCount)` | `service.go` | Clamps progress to `0..100` and saves CFI/page/scroll offset (plus page count if discovered). |
| `ListCollections` / `CreateCollection` / `UpdateCollection` / `DeleteCollection` | `service.go` | Full CRUD for user bookshelves/collections. |
| `SetItemCollections` / `ToggleItemCollection` | `service.go` | Replaces or toggles many-to-many bookshelf membership inside `collection_items`. |
| `scanItem(r)` | `service.go` | Shared row scanner converting SQLite nullable columns, `tags_json`, and `missing` ints into a `db.Item`. |

### `internal/profile` — Local Profile, Reviews, Stats & Backups
| Function | File | What it does |
| :--- | :--- | :--- |
| `GetProfile` / `UpdateProfile` | `service.go` | Reads/updates the single-row profile (`id = 1`) with length validation. |
| `PickAndSetAvatar` / `ClearAvatar` | `service.go` | Saves/replaces the local profile avatar via `metadata.SaveManagedImage` (removing stale extensions) or clears it. |
| `SaveReview(in)` | `service.go` | Validates status, half-star rating (`0.5–5.0`), and review length (≤2,000 chars); sets `progress_pct = 100` when marked `finished`; returns `sql.ErrNoRows` if `RowsAffected() == 0`. |
| `GetStats()` | `service.go` | Aggregates totals, reading/finished/rated counts, average rating, total disk size, and per-format counts. |
| `ExportBackupWithDialog` / `ExportBackupJSON` | `service.go` | Exports profile, settings, collections, and item annotations via `exportSettings`, `exportCollections`, `exportItemCollections`, and `exportItems` (all propagating DB errors). |
| `ImportBackupWithDialog` / `ImportBackupJSON` | `service.go` | Transactional restore of profile, settings, collections, and annotations matched by `file_hash` or `file_path`. |

### `internal/settings`, `internal/launcher` & `internal/server`
| Package / Function | File | What it does |
| :--- | :--- | :--- |
| `settings.GetAll` / `Get` / `Set` / `SetMany` | `settings/service.go` | SQLite key-value preference store (used for theme colors, brand icon, card density, reader prefs, and external app overrides). |
| `settings.PickAndSetBrandIcon` / `SetBrandIconFromPath` / `ClearBrandIcon` | `settings/service.go` | Manages the custom top-left brand icon file via `metadata.SaveManagedImage`, busts image caches via `ui_brand_icon_updated`, and cleans up stale files. |
| `launcher.OpenExternal(filePath, customApp)` | `launcher/launcher.go` | Cross-OS launcher using `exec.Command` directly (no shell): custom binary if set, else `xdg-open` / `open` / `rundll32`. |
| `server.MediaHandler.Middleware` | `server/media.go` | Intercepts `GET`/`HEAD` requests under `/local/*` (rejects others with `405`). Dispatches to `serveBook` (`http.ServeContent` w/ Range support + `mp4patch.go`), `serveComic` (`/local/comic/{id}/pages` & `/local/comic/{id}/page/{name}`), `serveAudio` (`/local/audio/{id}/chapters`), `serveCover`, and `serveQueryAsset` (avatar + brand icon). |
| `findStaticVideoTrackOffsets` / `patchedReadSeeker` | `server/mp4patch.go` | Scans `moov` in memory on `audio/mp4` files and patches 4-byte box tags to `"free"` on the fly for static 1-frame `vide` tracks (`stsz <= 1`) and `udta/meta/ilst/covr` artwork atoms, keeping file offsets & HTTP `206` Range requests intact with zero disk writes. |
| `serveConfinedFile` / `isSafeID` / `isWithinDir` | `server/media.go` | Security guards ensuring only safe alphanumeric IDs are queried and served files stay strictly inside their allowed directory (rejects `..` and `.`). |

---

## 3. Frontend Guide (Written for Backend Developers)

Think of the frontend as a **single in-memory controller (`App.tsx`)** that fetches snapshots from Go, holds them in React state, and passes data *down* plus callback functions *up* to pure display screens:

- **Props** = function arguments passed from parent to child.
- **State (`useState`)** = local reactive variable; updating it re-renders that component.
- **Effects (`useEffect`)** = lifecycle hooks that run when dependencies change (e.g., load data on startup, sync CSS variables whenever theme settings change, register/clean up keyboard listeners).

### Visual Component Tree

```mermaid
flowchart TD
    Main["main.tsx<br/>mounts React (bundles @wailsio/runtime)"] --> App["App.tsx<br/>state controller + keyboard shortcuts + drag/drop + toast"]
    App --> TopBar["TopBar.tsx<br/>BrandIcon, nav tabs, search, Add Books, Quick Menu"]
    App --> Views{"Active view"}
    App --> ImportModal["ImportModal.tsx"]
    App --> QuickMenu["QuickMenu.tsx<br/>stats, actions, Fullscreen & Close App"]
    App --> ReaderShell["ReaderShell.tsx<br/>(fullscreen overlay)"]

    Views --> HomeView["HomeView.tsx"]
    HomeView --> HeroBanner["HeroBanner.tsx"]
    HeroBanner --> AddBtn1["AddToBookshelfButton.tsx"]
    HomeView --> BookCarousel["BookCarousel.tsx"]
    BookCarousel --> BookCard1["BookCard.tsx"]

    Views --> LibraryView["LibraryView.tsx"]
    LibraryView --> SteamSelect["SteamSelect.tsx (Sort & Shelf filters)"]
    LibraryView --> BookCard2["BookCard.tsx"]
    LibraryView --> AddModal["AddBooksToShelfModal.tsx"]

    Views --> CollectionsView["CollectionsView.tsx"]

    Views --> ItemDetailView["ItemDetailView.tsx"]
    ItemDetailView --> ReviewEditor["ReviewEditor.tsx"]
    ReviewEditor --> StarRating["StarRating.tsx"]
    ItemDetailView --> AddBtn2["AddToBookshelfButton.tsx"]
    ItemDetailView --> EditMetaModal["EditMetaModal.tsx"]

    Views --> ProfileView["ProfileView.tsx"]

    Views --> SettingsView["SettingsView.tsx"]
    SettingsView --> Appearance["AppearanceSettings.tsx<br/>presets, color pickers, BrandIcon, live card preview"]

    ReaderShell --> Foliate["FoliateReader.tsx<br/>EPUB / MOBI / AZW3 / FB2 / CBZ / CBT / CBR"]
    ReaderShell --> Pdf["PdfReader.tsx<br/>pdfjs-dist w/ local worker"]
    ReaderShell --> Text["TextReader.tsx<br/>TXT / MD / sanitized HTML"]
    ReaderShell --> Audio["AudioReader.tsx<br/>MP3 / M4A / M4B"]
```

### "Where Do I Edit X?" Cheat Sheet

| If you want to change… | Open this file |
| :--- | :--- |
| How frontend calls Go functions | Generated `frontend/bindings/libraryos/internal/*/service.js` + `@wailsio/runtime` (see `lib/window.ts` for fullscreen) |
| TypeScript structs matching Go models | `frontend/src/types/models.ts` |
| Color presets, card sizes, corner radius, default brand name | `frontend/src/lib/theme.ts` |
| Global CSS tokens, focus rings, card hover glow, scrollbars | `frontend/src/index.css` |
| Top bar navigation, search box, or logo/title layout | `frontend/src/components/TopBar.tsx` + `BrandIcon.tsx` |
| Format badge colors, byte formatting, relative dates, status pills | `frontend/src/lib/format.ts` |
| Home hero banner or horizontal shelf rows | `frontend/src/views/HomeView.tsx` + `HeroBanner.tsx` + `BookCarousel.tsx` |
| Library filtering, sorting, or bookshelf header | `frontend/src/views/LibraryView.tsx` + `SteamSelect.tsx` |
| Bookshelf creation & quick-add workflows | `CollectionsView.tsx` + `AddToBookshelfButton.tsx` + `AddBooksToShelfModal.tsx` |
| Rating stars or short review box | `StarRating.tsx` + `ReviewEditor.tsx` |
| Fullscreen / Close App buttons or shortcuts list | `frontend/src/components/QuickMenu.tsx` |
| Appearance customization studio | `frontend/src/components/AppearanceSettings.tsx` |
| EPUB dark mode CSS, iframe arrow-key forwarding, or CBT/CBR loading | `frontend/src/reader/FoliateReader.tsx` + `tarLoader.ts` |
| PDF zoom, page jump, or page-1 cover thumbnail generation | `frontend/src/reader/PdfReader.tsx` |
| Markdown / plain text / HTML reading & sanitization | `frontend/src/reader/TextReader.tsx` |
| Audiobook playback, chapters, seek bar, speed & sleep timer | `frontend/src/reader/AudioReader.tsx` + `internal/server/mp4patch.go` |

### Three Tricky Frontend Details Worth Knowing

1. **Live Theming (`theme.ts` + `index.css`)**
   Instead of hardcoding hex colors like `#1b2838`, UI components use CSS custom properties (`var(--steam-bg)`, `var(--steam-bg-elevated)`, `var(--steam-surface)`, `var(--steam-accent)`, `var(--steam-accent-strong)`, `var(--steam-action)`). When you pick a preset or drag a color picker, `applyAppearanceToDOM()` updates those variables on `<html>` directly — instant live restyling with zero React re-render overhead.
2. **Why `SteamSelect.tsx` Exists**
   On Linux WebKitGTK, native HTML `<select>` popup menus ignore dark CSS and render white-on-white. `SteamSelect` renders a pure React dropdown menu so it always matches the active theme on Linux, macOS, and Windows.
3. **Reader Iframe Isolation (`FoliateReader.tsx`)**
   `foliate-js` renders each book chapter inside an isolated `<iframe>`. That means two things:
   - Publisher CSS inside the book can override `body` colors unless we inject stronger `!important` rules in `buildBookCSS()` (which strips bright callout boxes and dark-on-dark text while leaving images untouched).
   - Clicking inside the book traps keyboard focus in the iframe, so we listen for `foliate-js`'s `load` event on each section document and forward `ArrowLeft`, `ArrowRight`, `Escape`, and `F11` back out.
