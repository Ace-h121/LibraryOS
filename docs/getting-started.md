# Getting Started

This guide gets you from a fresh clone to building, running, and testing **LibraryOS**.

## Prerequisites

- **Go** `1.26+`
- **Node.js** `22.13+` and **`pnpm`** (required by `pdfjs-dist 5` and `vite 6`)
- **OS WebView dependencies**:
  - **Linux**: `gtk4`, `webkitgtk-6.0`, `libsoup-3`, `glib`, `pkg-config`, plus GStreamer plugins (`base`, `good`, `bad`, `libav`) for MP3/M4A/M4B audiobook playback
  - **macOS**: Xcode Command Line Tools (`xcode-select --install`)
  - **Windows**: WebView2 Runtime (preinstalled on Windows 11 and modern Windows 10)
- **Optional**: Wails v3 CLI (`go install github.com/wailsapp/wails/v3/cmd/wails3@v3.2.0`)

---

## Setup by Platform

### NixOS (Recommended)

The repository includes a [shell.nix](../shell.nix) that provisions Go, Node.js 22, `pnpm`, `pkg-config`, GTK4, WebKitGTK 6.0, `libsoup_3`, PipeWire + GStreamer plugins (`base`/`good`/`bad`/`libav` on `GST_PLUGIN_SYSTEM_PATH_1_0` for MP3/M4A/M4B audiobooks), and runtime GSettings schemas:

```bash
# Enter the dev shell
nix-shell

# Install frontend dependencies and build the embedded bundle
cd frontend && pnpm install && pnpm run build && cd ..

# Run the desktop app
go run .
```

### Debian / Ubuntu / Fedora / Arch

Install the GTK4 + WebKitGTK 6.0 headers, Node.js `22.13+`, and `pnpm` automatically (or see [Building Full Binaries](building.md) for the Docker/Podman build option, manual commands, and runtime-only packages):

```bash
./building/install-linux-deps.sh
cd frontend && pnpm install && pnpm run build && cd ..
go run .
```

> [!TIP]
> To build portable binaries without installing host build deps, use `wails3 task linux:docker` (add `GTK_VARIANT=gtk3` for Ubuntu 22.04 compatibility) or `wails3 task windows:docker` (add `ARCH=arm64` for Windows ARM64). See [Building Full Binaries](building.md).

### macOS & Windows

```bash
cd frontend && pnpm install && pnpm run build && cd ..
go build -o libraryos .    # libraryos.exe on Windows
./libraryos
```

---

## Everyday Commands

| Task | Command |
| :--- | :--- |
| Run app with live reload (NixOS) | `nix-shell --run "wails3 dev"` |
| Build production binary (NixOS) | `nix-shell --run "wails3 build"` |
| Cross-build Windows `amd64` / `arm64` | `wails3 task windows:cross` (add `ARCH=arm64`) |
| Run app locally without watcher (NixOS) | `nix-shell --run "go run ."` |
| Regenerate Wails TS bindings | `wails3 generate bindings -ts -clean=true -d frontend/bindings` |
| Rebuild frontend bundle | `cd frontend && pnpm run build` |
| Type-check frontend only | `cd frontend && pnpm exec tsc --noEmit` |
| Run Go vet & all unit tests | `go vet ./... && go test -v ./internal/...` |
| Build standalone desktop binary | `nix-shell --run "go build -tags production -ldflags='-s -w' -o libraryos ."` |
| Run app locally (NixOS) | `nix-shell --run "go run ."` |

For full release build steps across **Linux, macOS, and Windows** (including `.app` bundles, hiding the Windows console window, and a GitHub Actions matrix), see [Building Full Binaries](building.md).

> [!NOTE]
> `main.go` embeds `frontend/dist` at compile time via `//go:embed all:frontend/dist`.
> **Any time you edit frontend files, run `pnpm run build` inside `frontend/` before re-running `go run .` or `go build`.**

---

## Where LibraryOS Stores Data

| OS | Data Directory |
| :--- | :--- |
| Linux | `$XDG_DATA_HOME/LibraryOS` (defaults to `~/.local/share/LibraryOS`) |
| macOS | `~/Library/Application Support/LibraryOS` |
| Windows | `%AppData%\LibraryOS` |

Inside that folder:
- `library.db` — SQLite database (WAL mode)
- `covers/` — Extracted or user-selected cover images
- `books/` — Managed copies (only for files imported with **Copy to library** enabled)
- `avatars/` — Local profile avatar image

Deleting `library.db` safely resets the index without touching your in-place book files.

---

## Troubleshooting

### "Wails runtime unavailable" when clicking anything
Check two things in the codebase:
1. Make sure `@wailsio/runtime@3.2.0` is installed in `frontend/` and regenerate bindings with `wails3 generate bindings -ts -clean=true -d frontend/bindings` after changing any Go service method or struct.
2. [main.go](../main.go) should use `application.BundledAssetFileServer(assets)` alongside `application.NewService(...)` registrations for each backend service.

### `pkg-config: executable file not found` on NixOS
Run Go commands that compile `main.go` inside `nix-shell` so `pkg-config`, GTK4, and WebKitGTK 6.0 are on `PATH` and `PKG_CONFIG_PATH`. Pure-Go unit tests (`go test ./internal/...`) run even outside `nix-shell`.

### `ERR_PNPM_IGNORED_BUILDS` on `pnpm install`
`frontend/pnpm-workspace.yaml` already approves `esbuild` (`allowBuilds: esbuild: true`). If prompted after adding a new native package, run `pnpm approve-builds`.

### Audiobook `.m4a`/`.m4b` says "not supported by this WebView" on Linux
WebKitGTK delegates audio decoding to GStreamer. Launch inside `nix-shell` on NixOS (so `gst-plugins-bad` and `gst-libav` are on `GST_PLUGIN_SYSTEM_PATH_1_0`), or install them via [install-linux-deps.sh](../building/install-linux-deps.sh) on Debian/Ubuntu/Fedora/Arch. For NixOS desktop launchers outside `nix-shell`, either run `nix-shell /path/to/shell.nix --run /path/to/dist/libraryos` in the `.desktop` file or expose `gst_all_1.gst-plugins-bad` + `gst_all_1.gst-libav` on `environment.sessionVariables.GST_PLUGIN_SYSTEM_PATH_1_0`.
