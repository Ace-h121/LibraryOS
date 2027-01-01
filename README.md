# LibraryOS

An offline-first, cross-platform (Linux, macOS, Windows) digital book library and reader with a **SteamOS / Big Picture**-inspired interface.

## Screenshots

![LibraryOS Home — Hero Banner and Continue Reading shelf](docs/screenshots/home.png)

| Built-in Reader (Themes & OpenDyslexic) | Audiobook Player (Chapters, Speed & Sleep Timer) |
| :---: | :---: |
| ![Built-in EPUB reader](docs/screenshots/reader.png) | ![Built-in M4B audiobook player](docs/screenshots/audiobook.png) |

| Collections & Bookshelves | Theme & Branding Customization |
| :---: | :---: |
| ![Collections view](docs/screenshots/collections.png) | ![Color Themes & Custom Colors](docs/screenshots/themes.png) |

## Features

- **SteamOS-Style Interface**: Customizable dark themes/presets, custom top-left brand name & icon, adjustable card size/roundness, dynamic hero banner, horizontal carousels, quick-access menu (`Tab`) with fullscreen & quit controls, instant search (`/`), and bookshelves/collections.
- **Built-in Multi-Format Reader (100% Offline)**:
  - `EPUB`, `MOBI`, `AZW/AZW3/KF8` (DRM-free), `FB2/FB2.ZIP`, `CBZ`, `CBT` (`.tar`), and `CBR` (`.rar` + ZIP fallback) via `foliate-js` — with live Dark/Sepia/Light theme switching and bundled Serif, Sans, and **OpenDyslexic** fonts
  - `MP3`, `M4A`, `M4B` audiobooks via the built-in HTML5 `<audio>` player (loopback HTTP Range streaming, chapter skipping & drawer, zero-remux static cover-track patching for legacy `.m4b` files, playback speed, sleep timer, saved position)
  - `PDF` via locally bundled `pdfjs-dist` worker with HTTP Range streaming & lazy page-1 cover thumbnails
  - `TXT`, `Markdown`, `HTML` with sanitized rendering & dark/sepia/light themes
  - External OS launcher fallback for exotic or DRM-protected formats (`.djvu`, `.rtf`, etc.)
- **Hybrid Storage**: Reference files/folders in-place by default (zero duplication) or optionally copy imported files into LibraryOS's managed directory.
- **Local Profile, Ratings & Reviews**: Single local profile with avatar, bio, reading stats, half-star (`0.5–5.0`) ratings, short reviews (≤2,000 chars), reading statuses, saved progress, and portable JSON backup export/import.

## Architecture

- **Desktop shell & backend**: [Wails v3](https://v3.wails.io/) (Go)
- **Database**: Embedded pure-Go SQLite (`modernc.org/sqlite`) in WAL mode
- **Media streaming**: Wails `AssetOptions.Middleware` (plus a loopback-only `127.0.0.1:0` HTTP listener for `<audio>`) serving `/local/book/{id}`, `/local/comic/{id}/*`, `/local/audio/{id}/chapters`, `/local/cover/{id}`, `/local/avatar`, and `/local/brand-icon` with HTTP Range support (resolving IDs strictly via SQLite)
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 + `lucide-react`

## Development & Building

### NixOS (Orignal Dev Environment)

```bash
nix-shell
go install github.com/wailsapp/wails/v3/cmd/wails3@v3.2.0 # first time only
wails3 dev                                               # live reload (Go + Vite)
```

### Linux (Portable Binary via Docker / Podman)

```bash
wails3 task linux:docker                   # Ubuntu 24.04 (GTK4 + WebKitGTK 6.0)
wails3 task linux:docker GTK_VARIANT=gtk3  # Ubuntu 22.04 (GTK3 + WebKit2GTK 4.1)
```

### Linux (Native on Debian/Ubuntu/Fedora/Arch)

```bash
./building/install-linux-deps.sh          # Installs GTK4/WebKitGTK 6.0, GStreamer plugins, Node.js 22.13+, and pnpm
wails3 build
```

> **Linux audiobook note:** `.m4a`/`.m4b` AAC playback inside WebKitGTK requires GStreamer's `bad` and `libav` plugins (`shell.nix` and `install-linux-deps.sh` handle this automatically; on Fedora, enable RPM Fusion for `gstreamer1-libav`).

### Cross-Build Windows

```bash
wails3 task windows:cross                 # dist/libraryos.exe (amd64, pure Go)
wails3 task windows:cross ARCH=arm64      # dist/libraryos-arm64.exe (arm64)
wails3 task windows:docker                # same, inside Docker/Podman
```

Windows builds automatically embed the app icon, version info, and `asInvoker` manifest from `rsrc_windows_*.syso` (source config in `winres/`). See [Building Full Binaries](docs/building.md) for regeneration and code-signing notes.

### Android (Preview Port)

```bash
nix-shell building/shell-android.nix --run ./building/build-android.sh   # NixOS
./building/build-android.sh                                              # with ANDROID_HOME + ANDROID_NDK_HOME set
```

See [Android Port Guide](docs/android.md) for the full list of Android changes, install commands, and troubleshooting (or [Building Full Binaries](docs/building.md#android-preview-port) for all platforms). Current preview limitations: no `Open Externally`, no folder watching, and `WailsPathHandler` buffers full responses without HTTP `206` Range slicing yet.

### macOS & Windows (Native)

Install Go, Node.js 22+, `pnpm`, and the `wails3` CLI (on Windows, WebView2 runtime is used automatically; on macOS, Xcode Command Line Tools provide WebKit). Run:

```bash
cd frontend && pnpm install && pnpm run build && cd ..
wails3 build
```

## Running Tests

```bash
go vet ./internal/...
go test -v ./internal/...
cd frontend && pnpm run build
```

## Documentation

Developer onboarding docs live in [`docs/`](docs/README.md):
- [Getting Started](docs/getting-started.md) — setup, builds, tests, and troubleshooting
- [Backend Code Flow](docs/code-flow-backend.md) — Go task cheat sheet, startup/import/streaming flows, MP4 patching, and gotchas
- [Frontend Code Flow](docs/code-flow-frontend.md) — React task cheat sheet, component tree, reader engines, and WebKitGTK notes
- [Building Full Binaries](docs/building.md) — standalone release builds for Linux, macOS, Windows, and CI
- [Architecture](docs/architecture.md) — module map, Wails v3 bridge, media streaming, and schema
- [Contributing & Recipes](docs/contributing.md) — adding backend methods, book formats, and Kiwix plans

## Planned

- Kiwix (`.zim`) offline archive metadata indexing and external Kiwix Desktop launching.
- Android `WailsPathHandler` HTTP `206` Range streaming for large PDFs and audiobooks.

## Built With (Key Open-Source Dependencies)

- [Wails v3](https://v3.wails.io/), [modernc.org/sqlite](https://pkg.go.dev/modernc.org/sqlite), [audiometa](https://github.com/simonhull/audiometa), [rardecode](https://github.com/nwaples/rardecode)
- [React](https://react.dev/), [Vite](https://vite.dev/), [Tailwind CSS](https://tailwindcss.com/), [foliate-js](https://github.com/johnfactotum/foliate-js), [pdfjs-dist](https://github.com/mozilla/pdf.js), [marked](https://marked.js.org/), [DOMPurify](https://github.com/cure53/DOMPurify), [lucide-react](https://lucide.dev/), and [OpenDyslexic](https://opendyslexic.org/) (`@fontsource/opendyslexic`, SIL OFL)
