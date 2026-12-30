# Backend Code Flow & Cheat Sheet (`main.go` & `internal/`)

Task-oriented guide to the **pure-Go backend**. See [Frontend Code Flow](code-flow-frontend.md) for the React UI & readers, or [Code Flow Hub](code-flow.md) for how both sides meet.

---

## "Where Do I Edit X?" Cheat Sheet

| If you want to change… | Open this file | Key functions / symbols |
| :--- | :--- | :--- |
| App startup, window options, drag-and-drop, OS file pickers | [`main.go`](../main.go) | `main()`, `pickSingleFile()`, `WindowFilesDropped` |
| Loopback HTTP server for `<audio>` streaming | [`main.go`](../main.go) + [`internal/library/service.go`](../internal/library/service.go) | `net.Listen("tcp", "127.0.0.1:0")`, `SetMediaBaseURL()`, `GetMediaBaseURL()` |
| Where LibraryOS stores DB, covers, managed books, avatars | [`internal/paths/paths.go`](../internal/paths/paths.go) | `Resolve(overrideRoot)`, `userDataRoot()` |
| SQLite connection, pragmas, WAL mode, or schema tables | [`internal/db/db.go`](../internal/db/db.go) + [`internal/db/migrations.go`](../internal/db/migrations.go) | `Open()`, `migrate()`, `schemaV1` |
| Shared JSON models, reading statuses, or review limits | [`internal/db/models.go`](../internal/db/models.go) | `Item`, `Profile`, `StatusOrder`, `MaxReviewLength`, `AppCapabilities` |
| Supported extensions, MIME types, or built-in reader list | [`internal/metadata/extract.go`](../internal/metadata/extract.go) | `SupportedExtensions`, `formatMime`, `BuiltinReadableFormats`, `SupportedFileFilterPattern()` |
| EPUB title/author/description/cover extraction | [`internal/metadata/epub.go`](../internal/metadata/epub.go) | `extractEPUB()`, `stripSimpleHTML()` |
| Comic archive cover/page extraction (`.cbz`, `.cbt`, `.cbr`) | [`internal/metadata/cbz.go`](../internal/metadata/cbz.go), [`cbt.go`](../internal/metadata/cbt.go), [`cbr.go`](../internal/metadata/cbr.go) | `extractCBZ()`, `extractCBT()`, `extractCBR()`, `ListCBRPages()`, `ReadCBRPage()` |
| Audiobook metadata, artwork, or chapter extraction | [`internal/metadata/audio.go`](../internal/metadata/audio.go) + [`chapterHelper.go`](../internal/metadata/chapterHelper.go) | `ExtractAudio()`, `ListAudioChapters()` |
| Plain text / Markdown / HTML title extraction | [`internal/metadata/text.go`](../internal/metadata/text.go) | `extractText()` |
| Dedupe hashing, fallback titles, sorting rules, cover cleanup | [`internal/metadata/extract.go`](../internal/metadata/extract.go) | `PartialSHA256()`, `TitleFromFilename()`, `SortTitle()`, `SaveManagedImage()` |
| Importing files, copy-to-managed vs in-place, rollback | [`internal/library/importer.go`](../internal/library/importer.go) | `ImportFile()`, `copyIntoManaged()` |
| Watched folder scanning or missing-file detection | [`internal/library/scanner.go`](../internal/library/scanner.go) | `ScanFolder()`, `ReconcileMissing()` |
| Search, filters, sorting, bookshelves CRUD, reader progress | [`internal/library/service.go`](../internal/library/service.go) | `ListItems()`, `GetItem()`, `SaveReaderProgress()`, `ListCollections()`, `ToggleItemCollection()` |
| Capabilities exposed to frontend (single source of truth) | [`internal/library/service.go`](../internal/library/service.go) | `GetCapabilities()` |
| Opening unsupported/DRM files in external OS apps | [`internal/launcher/launcher.go`](../internal/launcher/launcher.go) | `OpenExternal(filePath, customApp)` |
| Local profile, avatar, half-star ratings, reviews, stats | [`internal/profile/service.go`](../internal/profile/service.go) | `GetProfile()`, `UpdateProfile()`, `PickAndSetAvatar()`, `SaveReview()`, `GetStats()` |
| Portable JSON backup export & transactional restore | [`internal/profile/service.go`](../internal/profile/service.go) | `ExportBackupWithDialog()`, `ExportBackupJSON()`, `ImportBackupJSON()` |
| Key-value settings, themes, or custom brand icon | [`internal/settings/service.go`](../internal/settings/service.go) | `GetAll()`, `SetMany()`, `PickAndSetBrandIcon()`, `ClearBrandIcon()` |
| HTTP `/local/*` routes (books, comics, chapters, covers, avatars) | [`internal/server/media.go`](../internal/server/media.go) | `Middleware()`, `serveBook()`, `serveComic()`, `serveAudio()`, `serveCover()`, `serveQueryAsset()` |
| Zero-remux `.m4a`/`.m4b` static cover-art patching | [`internal/server/mp4patch.go`](../internal/server/mp4patch.go) | `findStaticVideoTrackOffsets()`, `findCoverArtOffsets()`, `patchedReadSeeker` |
| Security checks on `/local/*` IDs and file paths | [`internal/server/media.go`](../internal/server/media.go) | `isSafeID()`, `isWithinDir()`, `serveConfinedFile()` |

---

## Key Backend Flows

### 1. App Startup (`main.go`)

```mermaid
sequenceDiagram
    participant OS as Desktop / Android OS
    participant Go as main.go (Wails v3)
    participant DB as SQLite (library.db)
    participant HTTP as Loopback 127.0.0.1:0

    OS->>Go: Launch binary
    Go->>Go: paths.Resolve("") creates Root, books/, covers/, avatars/
    Go->>DB: db.Open() sets WAL + runs idempotent schemaV1
    Go->>Go: server.NewMediaHandler(conn, covers, avatar)
    Go->>HTTP: net.Listen("tcp", "127.0.0.1:0") + http.Serve(mediaHandler.Middleware)
    Go->>Go: Wire settingsSvc, librarySvc (SetMediaBaseURL), profileSvc
    Go->>Go: application.New() registers services + BundledAssetFileServer
    Go->>OS: Open 1280×800 dark window (#0e141b) + WindowFilesDropped handler
```

### 2. Importing a Book

```mermaid
flowchart LR
    A["PickFiles / Folder Scan / OS Drop"] --> B["ImportFile()"]
    B --> C["PartialSHA256()<br/>(size + first/last 1 MiB)"]
    C --> D{"Duplicate in SQLite?"}
    D -->|Yes| E["Clear missing=0, skip"]
    D -->|No| F["Optional copy into books/"]
    F --> G["metadata.Extract()<br/>(falls back to filename)"]
    G --> H["SaveManagedImage() -> covers/"]
    H --> I["INSERT INTO items<br/>(rolls back copy on DB error)"]
```

### 3. Streaming Media & Audiobooks (`/local/*`)

- **Books & PDFs:** `GET /local/book/{id}` → SQLite lookup → `http.ServeContent` (HTTP `206 Partial Content` Range requests).
- **Audiobooks (`.m4a`/`.m4b`):** Same `serveBook` route, served over the loopback `127.0.0.1:0` URL (WebKitGTK rejects custom `wails://` schemes on `<audio>`). If `findStaticVideoTrackOffsets()` finds 1-frame `vide` tracks or `udta/meta/ilst/covr` artwork atoms, `patchedReadSeeker` rewrites those 4-byte tags to `"free"` on the fly.
- **Chapters:** `GET /local/audio/{id}/chapters` → `metadata.ListAudioChapters()` → JSON array of `{ index, title, startSec, endSec }`.
- **Comics (`.cbr`):** `GET /local/comic/{id}/pages` (JSON listing) and `GET /local/comic/{id}/page/{name}` (individual page bytes, cached 24h).
- **Images:** `GET /local/cover/{id}`, `/local/avatar`, `/local/brand-icon` (checked with `isWithinDir`).

---

## Four Tricky Backend Gotchas Worth Knowing

1. **Never embed `*os.File` in `patchedReadSeeker` (`mp4patch.go`)**
   Embedding `*os.File` promotes `(*os.File).WriteTo`, which `http.ServeContent`'s `io.CopyN` prefers over `Read()` via Linux `sendfile(2)` on real TCP sockets — completely bypassing the `"trak"`/`"covr"` → `"free"` byte patch. Keep `file *os.File` as a **named field** and forward only `Read` and `Seek`.
   *(Verified with a real-TCP `httptest.NewServer` test in [`mp4patch_test.go`](../internal/server/mp4patch_test.go).)*

2. **SQLite uses `SetMaxOpenConns(1)` + WAL (`internal/db/db.go`)**
   Pure-Go SQLite (`modernc.org/sqlite`) avoids `SQLITE_BUSY` write races cleanly when Go pools a single connection in WAL mode.

3. **Zero CGo in `internal/` & Zero Shell Interpolation**
   Keeping `internal/` pure Go keeps `wails3 task windows:cross` (`CGO_ENABLED=0`) working. External launchers (`internal/launcher/launcher.go`) pass args straight to `exec.Command` without shell strings, and `/local/*` routes resolve **SQLite IDs only** (never raw filesystem paths).

4. **Regenerate Bindings After Changing Exported Methods or Structs**
   After editing any exported method on `library.Service`, `profile.Service`, or `settings.Service` (or structs in `internal/db/models.go`), run:
   ```bash
   wails3 generate bindings -ts -clean=true -d frontend/bindings
   ```
   *(All `internal/` packages stay GUI-free via `DialogHooks`, so `go test -count=1 ./internal/...` runs headlessly everywhere.)*
