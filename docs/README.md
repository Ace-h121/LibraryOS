# LibraryOS Developer Documentation

Welcome to **LibraryOS** — an offline-first, cross-platform desktop digital book library and reader built with **Wails v3 (Go)**, **SQLite (`modernc.org/sqlite`)**, and **React + TypeScript + Vite + Tailwind CSS v4**.

## Onboarding Guide Index

| Doc | What it covers |
| :--- | :--- |
| [Getting Started](getting-started.md) | Environment setup (NixOS `shell.nix`, Linux, macOS, Windows), build/run commands, tests, and common gotchas |
| [Backend Code Flow](code-flow-backend.md) | Go "Where do I edit X?" cheat sheet, startup/import/streaming diagrams, zero-remux MP4 patching, and backend gotchas |
| [Frontend Code Flow](code-flow-frontend.md) | React "Where do I edit X?" cheat sheet, component tree, reader engines (incl. OpenDyslexic & AudioReader), and WebKitGTK gotchas |
| [Building Release Binaries](building.md) | Producing standalone offline binaries for Linux, macOS, Windows, and Android (plus CI matrix example) |
| [Android Port Guide](android.md) | Complete list of Android changes across Go, React, Gradle/Java, build tooling, troubleshooting, and future improvements |
| [Architecture](architecture.md) | High-level system diagram, Go/frontend module map, SQLite schema, Wails v3 IPC bridge, and media streaming |
| [Contributing & Recipes](contributing.md) | Step-by-step guides for adding backend methods, book formats, UI views, tests, and post-MVP Kiwix `.zim` support |

## Quick Mental Model

1. **Go backend (`main.go` + `internal/`)** owns disk access, SQLite, metadata extraction, hybrid file import, and OS dialogs/launchers.
2. **React frontend (`frontend/src/`)** renders the SteamOS-inspired UI and hosts the built-in offline readers (`foliate-js`, `pdfjs-dist`, `marked` + `DOMPurify`).
3. **Two communication channels connect them:**
   - **Typed RPC** via `@wailsio/runtime` and Wails-generated `frontend/bindings/` for small metadata commands and queries.
   - **HTTP Range streaming** via `internal/server/media.go` (`/local/book/{id}`, `/local/comic/{id}/*`, `/local/audio/{id}/chapters`, `/local/cover/{id}`, `/local/avatar`, `/local/brand-icon`) plus a loopback-only `127.0.0.1:0` listener for `<audio>` playback and on-the-fly MP4 cover-track patching (`mp4patch.go`).
