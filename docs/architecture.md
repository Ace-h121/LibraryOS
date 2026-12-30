# Architecture Overview

LibraryOS uses a clean split between a **pure-Go desktop backend** (via Wails v3) and a **React + TypeScript frontend** embedded directly inside the binary so everything runs **100% offline**.

```mermaid
flowchart LR
    subgraph Frontend["frontend/src (React 19 + TS + Tailwind v4)"]
        App["App.tsx (State, Shortcuts, Toast, Drag & Drop)"]
        Views["Views (Home, Library, Collections, Detail, Profile, Settings)"]
        Reader["Built-in Reader (foliate-js / pdf.js / marked + DOMPurify / HTML5 audio)"]
        API["frontend/bindings/ + @wailsio/runtime"]
    end

    subgraph Wails["Wails v3 Host (main.go)"]
        Asset["BundledAssetFileServer (serves frontend/dist)"]
        MW["internal/server/media.go (/local/book/:id, /local/comic/:id/*, /local/audio/:id/chapters, /local/cover/:id, /local/avatar, /local/brand-icon)"]
        Loopback["Loopback HTTP (127.0.0.1:0) for <audio> Range streaming"]
        Bindings["Service Registry (Library, Profile, Settings)"]
    end

    subgraph Core["internal/ Go Packages"]
        Lib["library/ (importer, scanner, service)"]
        Prof["profile/ (ratings, reviews, stats, JSON backup)"]
        Meta["metadata/ (epub, cbz, cbt, cbr, audio, text, partial SHA-256)"]
        Launch["launcher/ (cross-OS exec.Command)"]
        Set["settings/ (KV store + brand icon)"]
        DB[("SQLite via modernc.org/sqlite")]
    end

    Views --> App
    App --> API
    API -->|"POST /wails/runtime"| Bindings
    Reader -->|"HTTP Range GET"| MW
    Reader -->|"Audio HTTP 206 GET"| Loopback
    Loopback --> MW
    Views -->|"Cover/Avatar GET"| MW
    Bindings --> Lib
    Bindings --> Prof
    Bindings --> Set
    Lib --> Meta
    Lib --> Launch
    Lib --> DB
    Prof --> DB
    Set --> DB
    MW --> DB
```

---

## Backend Module Map (`internal/`)

| Package | Responsibility |
| :--- | :--- |
| `internal/paths` | Computes and creates OS-standard data directories (`library.db`, `covers/`, `books/`, `avatars/`) across Linux, macOS, Windows, and Android (via Wails's `HOME` app-files mapping). Accepts an override root for isolated unit tests. |
| `internal/db` | Opens SQLite in WAL mode (`SetMaxOpenConns(1)` to avoid lock contention), enables foreign keys, runs idempotent schema migrations, and defines shared JSON models. |
| `internal/metadata` | Pure-Go format detection, `PartialSHA256` hashing (file size + first/last 1 MiB for fast dedupe on huge files), cover/image saving (`SaveManagedImage`), and extractors for `epub`, `cbz`, `cbt`, `cbr` (`rardecode/v2` + ZIP fallback + comic page streaming), `mp3`/`m4a`/`m4b` (`audiometa` metadata, artwork & chapter listing), `txt`, `md`, and `html`. |
| `internal/library` | Hybrid importer (`reference` in-place vs `managed` copy into `books/`), recursive folder scanner, missing-file reconciliation, search/filter/sort queries, collections CRUD, progress saving, backend capability export (`GetCapabilities`), and loopback audio base URL (`GetMediaBaseURL`). |
| `internal/profile` | Single local profile (`id = 1`), avatar management, review/rating validation (`0.5–5.0` half-stars, max 2,000 chars), stats aggregation, and portable JSON backup export/import. |
| `internal/launcher` | Cross-OS external file launcher (`xdg-open`, `open`, `rundll32 url.dll,FileProtocolHandler`, or custom binary). Always passes arguments directly to `exec.Command` (no shell interpolation). |
| `internal/server` | `MediaHandler.Middleware` intercepting `/local/book/{id}`, `/local/comic/{id}/pages`, `/local/comic/{id}/page/{name}`, `/local/audio/{id}/chapters`, `/local/cover/{id}`, `/local/avatar`, and `/local/brand-icon`. Streams books via `http.ServeContent` (with HTTP Range requests) and uses `mp4patch.go` to hide 1-frame `vide` tracks and embedded `covr` artwork atoms on the fly during `.m4a`/`.m4b` reads so WebKitGTK/GStreamer seeks cleanly without remuxing. |
| `internal/settings` | Simple SQLite key-value store for defaults, theme/appearance prefs, custom top-left brand icon management, reader typography prefs, and per-format external reader overrides. |

### Security Model for `/local/*`
- Endpoints accept **only SQLite item IDs**, never filesystem paths.
- `isSafeID` restricts IDs to alphanumeric characters, `-`, and `_`.
- Cover and avatar paths are checked with `isWithinDir` before calling `http.ServeFile`.

---

## Wails v3 Official Bindings & Runtime

LibraryOS uses the official Wails v3 workflow:

1. **`main.go` registers services** via `application.NewService(svc)`.
2. **`wails3 generate bindings -ts -clean=true -d frontend/bindings`** inspects the Go services and outputs typed TypeScript clients + models under `frontend/bindings/`.
3. **Frontend components import directly** from `frontend/bindings/` (`$Call.ByID(...)`) and `@wailsio/runtime` (`Application`, `Events`, `System`, `Window`), and `frontend/src/types/models.ts` re-exports the generated Go model classes so there is a single source of truth across Go and TypeScript.

---

## Frontend Structure (`frontend/src/`)

- `App.tsx` — Central state container, navigation history, global keyboard shortcuts (`/` search, `Tab` quick menu, `Esc` back/close), OS drag-and-drop toast/refresh, and fullscreen reader mount.
- `lib/window.ts` — Fullscreen helper combining the standard Fullscreen API (for reliable Wayland GTK4 exit-fullscreen) with `@wailsio/runtime`'s `Window` fallback.
- `lib/format.ts` — Shared formatting helpers (bytes, relative dates, status chips, format badge colors, placeholder cover gradients).
- `lib/theme.ts` — Theme presets, color customization CSS variables (`--steam-*`), card density/radius sizing helpers, and custom brand name/icon settings.
- `components/` — Reusable SteamOS visual primitives (`TopBar`, `BrandIcon`, `HeroBanner`, `BookCarousel`, `BookCard`, `StarRating`, `ReviewEditor`, `ImportModal`, `EditMetaModal`, `QuickMenu` with fullscreen & quit controls, `AppearanceSettings`, `SteamSelect`, `AddToBookshelfButton`, `AddBooksToShelfModal`).
- `views/` — Top-level screens (`HomeView`, `LibraryView`, `CollectionsView`, `ItemDetailView`, `ProfileView`, `SettingsView`).
- `reader/` — Fullscreen offline reader shell and format engines:
  - `FoliateReader.tsx` — wraps `foliate-js`'s `<foliate-view>` custom element (`epub`, `mobi`, `azw`, `azw3`, `kf8`, `fb2`, `cbz`, `cbt`, `cbr`).
  - `tarLoader.ts` — lightweight browser-side POSIX/USTAR `.tar` loader used to feed `.cbt` archives to `foliate-js`'s comic reader.
  - `PdfReader.tsx` — wraps `pdfjs-dist` with a locally bundled worker (`?url` import) and lazy page-1 cover thumbnail generation.
  - `TextReader.tsx` — renders `txt`, `md` (`marked`), and `html` sanitized via `DOMPurify`.
  - `AudioReader.tsx` — streams `mp3`, `m4a`, and `m4b` audiobooks over the loopback `127.0.0.1:0` HTTP URL from `LibraryService.GetMediaBaseURL()` (with Blob URL fallback for custom-scheme WebViews), chapter skipping/ticks & TOC drawer via `/local/audio/{id}/chapters`, skip ±15s/30s, speed selector, sleep timer, clock-gated resume seek, and saved playback position.

---

## Database Schema Summary

Defined in [internal/db/migrations.go](../internal/db/migrations.go):

- `profile` — Single-row local profile (`CHECK (id = 1)`).
- `watched_folders` — User directories scanned recursively in-place.
- `items` — Indexed books with metadata, storage mode, hash, progress, rating, review, and extensible `metadata_json`.
- `collections` & `collection_items` — Many-to-many custom shelves with cascading deletes.
- `settings` — Key-value application preferences.
