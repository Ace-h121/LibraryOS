# Building Full Binaries (Linux, macOS, Windows)

LibraryOS compiles to a **single self-contained offline binary** with the React frontend, icons, and `pdf.js` worker embedded inside via `//go:embed all:frontend/dist`.

> [!IMPORTANT]
> **Build natively on each OS (recommended):** While all of LibraryOS's own backend logic is pure Go (`modernc.org/sqlite` needs no CGo), **Wails v3** binds against each OS's native webview layer (WebKitGTK on Linux, WebKit/Cocoa on macOS, WebView2 on Windows). Because of that, the most reliable way to produce release binaries is building on each target OS — locally or via a CI matrix (example at the bottom).

---

## Official Wails v3 Task Commands (`Taskfile.yml`)

All builds are defined once in [Taskfile.yml](../Taskfile.yml) (with [build/config.yml](../build/config.yml)). Install the CLI once with `go install github.com/wailsapp/wails/v3/cmd/wails3@v3.2.0`:

| Command | Target | Notes |
| :--- | :--- | :--- |
| `wails3 dev` | Live-reload desktop dev | Watches `*.go`, regenerates bindings, runs Vite (`5173`) + `bin/libraryos-dev` |
| `wails3 build` / `wails3 task linux:build` | Linux (`dist/libraryos`) | Add `EXTRA_TAGS=gtk3` for GTK3/WebKit2GTK 4.1 fallback |
| `wails3 task linux:docker` | Portable Linux (`dist/libraryos`) | Ubuntu 24.04 (`gtk4`) or `GTK_VARIANT=gtk3` (Ubuntu 22.04) |
| `wails3 task macos:build` | macOS (`dist/LibraryOS.app`) | `ARCH=arm64\|amd64\|universal` (must run on macOS) |
| `wails3 task windows:build` | Native Windows (`dist/libraryos.exe`) | `ARCH=amd64\|arm64`, embeds `rsrc_windows_*.syso` |
| `wails3 task windows:cross` | Cross-build Windows (`dist/libraryos*.exe`) | Pure-Go `CGO_ENABLED=0` from Linux/macOS (`ARCH=amd64\|arm64`) |
| `wails3 task windows:docker` | Cross-build Windows in Docker | Skips Ubuntu/GTK stage (`ARCH=amd64\|arm64`) |
| `wails3 task android:build` | Android APK (`dist/libraryos-*.apk`) | `ARCH=arm64\|amd64\|fat`, `PRODUCTION=true\|false` |
| `wails3 task android:run:device` | Build, install & launch on phone | Uses `adb` over USB (`dev.libraryos.app`) |
| `wails3 task test` | `go vet` + unit tests | Runs `./internal/...` |

Pass `SKIP_FRONTEND=true` to any task when reusing an already-built `frontend/dist`. (`building/build-android.sh` is kept as the internal NDK + Gradle 9 helper invoked by `android:build`.)

---

## Step 0: Regenerate Bindings & Build the Frontend First

Before running any manual Go build command, regenerate the official Wails TypeScript bindings (whenever Go services/structs changed) and compile the embedded frontend bundle:

```bash
wails3 generate bindings -ts -clean=true -d frontend/bindings
cd frontend
pnpm install --frozen-lockfile   # or `pnpm install` if no lockfile yet
pnpm run build                   # runs `tsc --noEmit && vite build`
cd ..
```

All build scripts in `building/` run `wails3 generate bindings` automatically when `wails3` is available (on `PATH` or at `~/go/bin/wails3`). This outputs `frontend/dist/`, which `main.go` embeds directly into the final executable.

---

## Common Production Flags

Wails `v3.2.0`'s official `Taskfile.yml` uses these flags for release builds:

- `-tags production` — required for release builds (minified runtime, disables dev-server hooks)
- `-trimpath -buildvcs=false` — reproducible builds without leaking local filesystem paths
- `-ldflags="-s -w"` — strips debug symbols/DWARF to significantly reduce binary size
- `-ldflags="-H windowsgui -s -w"` — Windows only; hides the background console window when double-clicking `libraryos.exe`

---

## Linux

### Option A: Docker / Podman (Recommended for Portable Binaries)

Uses the multi-stage [Dockerfile.linux](../building/Dockerfile.linux) and [`.dockerignore`](../.dockerignore) to produce a clean `dist/libraryos` with zero host build dependencies (supports either `docker` or `podman`):

```bash
wails3 task linux:docker                  # Ubuntu 24.04 (GTK4 + WebKitGTK 6.0)
wails3 task linux:docker GTK_VARIANT=gtk3 # Ubuntu 22.04 (GTK3 + WebKit2GTK 4.1 — widest compat)
```

```mermaid
flowchart LR
    Ignore[".dockerignore"] --> S1["Stage 1: frontend\nnode:22-bookworm-slim\n(pnpm install + build)"]
    Ignore --> S2["Stage 2: builder (Linux)\nubuntu:24.04 or 22.04\n(Go 1.27.0 + GTK/WebKitGTK)"]
    Ignore --> S4["Stage 4: windows-builder\ngolang:1.27-bookworm\n(CGO_ENABLED=0)"]
    S1 -->|"frontend/dist"| S2
    S1 -->|"frontend/dist"| S4
    S2 -->|"/out/libraryos"| S3["Stage 3: export\n(--target export)"]
    S4 -->|"/out/libraryos*.exe"| S5["Stage 5: export-windows\n(--target export-windows)"]
    S3 --> OutL["dist/libraryos"]
    S5 --> OutW["dist/libraryos.exe\n(or -arm64.exe)"]
```

- **Stage 1 (`frontend`)**: installs `pnpm` via `npm`, copies only lockfile/config first (so Go-only changes reuse the cached `node_modules` layer), and runs `pnpm run build`.
- **Stage 2 (`builder`)**: installs native GTK/WebKitGTK dev headers and the official Go `1.27.0` tarball (avoiding glibc mismatches on Ubuntu 22.04), caches `go mod download`, copies `frontend/dist` from Stage 1, and builds with `CGO_ENABLED=1 -ldflags="-s -w"`.
- **Stage 3 (`export`)**: `FROM scratch` so `docker build --output type=local,dest=dist` writes only `dist/libraryos` without leaving a container behind.
- **Stage 4 (`windows-builder`) & Stage 5 (`export-windows`)**: cross-compiles pure-Go `libraryos.exe` (`--amd64` default) or `libraryos-arm64.exe` (`--arm64`) using `golang:1.27-bookworm` with `CGO_ENABLED=0 -ldflags="-H windowsgui -s -w"`. BuildKit skips Stage 2 completely when targeting Windows.
- **Target machine**: needs only the matching runtime libraries (`./building/install-linux-deps.sh --runtime`, plus `--gtk3` if built with `--gtk3`).
- **NixOS note**: start the Docker daemon first (`sudo systemctl start docker`) if it isn't running. Unlike `wails3 build` inside `nix-shell`, the Docker binary links against standard glibc instead of `/nix/store`.

### Option B: Native Build Prerequisites

Run the auto-detecting helper script on **Ubuntu/Debian**, **Fedora**, or **Arch Linux**:

```bash
./building/install-linux-deps.sh            # Full build dependencies (GTK4 + WebKitGTK 6.0)
./building/install-linux-deps.sh --runtime  # Runtime libraries only (to run a prebuilt binary)
./building/install-linux-deps.sh --gtk3     # GTK3 + WebKit2GTK 4.1 fallback for older distros
```

Or install manually:

| Distro | Build Requirements | Runtime Only (prebuilt binary) |
| :--- | :--- | :--- |
| **NixOS** | Provided automatically by `nix-shell` (`shell.nix`) | Run inside `nix-shell` or package via Nix |
| **Ubuntu 24.04+ / Debian 13+** | `sudo apt install build-essential pkg-config libgtk-4-dev libwebkitgtk-6.0-dev xdg-utils gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-libav curl ca-certificates gnupg`, then Node.js 22 via [NodeSource](https://github.com/nodesource/distributions) (`setup_22.x` + `apt install -y nodejs`) and `sudo npm install -g pnpm` | `sudo apt install libgtk-4-1 libwebkitgtk-6.0-4 libsoup-3.0-0 libglib2.0-0 xdg-utils gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-libav` |
| **Fedora 40+** | `sudo dnf install gcc pkgconf-pkg-config gtk4-devel webkitgtk6.0-devel xdg-utils gstreamer1-plugins-base gstreamer1-plugins-good gstreamer1-plugins-bad-free curl ca-certificates`, then Node.js 22 via [NodeSource](https://github.com/nodesource/distributions) (`setup_22.x` + `dnf install -y nodejs`) and `sudo npm install -g pnpm` *(add RPM Fusion `gstreamer1-libav` for full `.m4a`/`.m4b` AAC support)* | `sudo dnf install gtk4 webkitgtk6.0 libsoup3 glib2 xdg-utils gstreamer1-plugins-base gstreamer1-plugins-good gstreamer1-plugins-bad-free` *(add RPM Fusion `gstreamer1-libav` for full AAC)* |
| **Arch Linux** | `sudo pacman -S --needed base-devel pkgconf gtk4 webkitgtk-6.0 xdg-utils gst-plugins-base gst-plugins-good gst-plugins-bad gst-libav nodejs pnpm` | `sudo pacman -S --needed gtk4 webkitgtk-6.0 libsoup3 glib2 xdg-utils gst-plugins-base gst-plugins-good gst-plugins-bad gst-libav` |

### Build Command (GTK4 + WebKitGTK 6.0 — default)

On **NixOS**:

```bash
nix-shell --run 'go build -tags production -ldflags="-s -w" -o dist/libraryos .'
```

On **Debian / Ubuntu / Fedora / Arch**:

```bash
go build -tags production -ldflags="-s -w" -o dist/libraryos .
```

### Older Linux Distros (GTK3 + WebKit2GTK 4.1 fallback)

For older distros without WebKitGTK 6.0 (e.g., Ubuntu 22.04 LTS, Debian 12), install `libgtk-3-dev` + `libwebkit2gtk-4.1-dev` and add the `gtk3` tag:

```bash
go build -tags "production gtk3" -ldflags="-s -w" -o dist/libraryos .
```

### Optional: Desktop Menu Entry (`~/.local/share/applications/libraryos.desktop`)

```ini
[Desktop Entry]
Type=Application
Name=LibraryOS
Comment=Offline digital book library and reader
Exec=/path/to/libraryos
Terminal=false
Categories=Office;Education;Utility;
```

---

## macOS

### Prerequisites

- Xcode Command Line Tools:
  ```bash
  xcode-select --install
  ```
- Go `1.27+`, Node.js `22+`, `pnpm`

### Build Single-Arch Binary

Apple Silicon (`arm64`):

```bash
CGO_ENABLED=1 GOARCH=arm64 go build -tags production -ldflags="-s -w" -o dist/libraryos-arm64 .
```

Intel (`amd64`):

```bash
CGO_ENABLED=1 GOARCH=amd64 go build -tags production -ldflags="-s -w" -o dist/libraryos-amd64 .
```

### Optional: Universal Binary (`arm64` + `amd64`)

```bash
lipo -create -output dist/libraryos dist/libraryos-arm64 dist/libraryos-amd64
```

### Optional: Wrap as a Clickable `LibraryOS.app` Bundle

```bash
mkdir -p dist/LibraryOS.app/Contents/MacOS
cp dist/libraryos dist/LibraryOS.app/Contents/MacOS/LibraryOS
chmod +x dist/LibraryOS.app/Contents/MacOS/LibraryOS

cat > dist/LibraryOS.app/Contents/Info.plist <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>LibraryOS</string>
  <key>CFBundleIdentifier</key><string>dev.libraryos.app</string>
  <key>CFBundleName</key><string>LibraryOS</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
EOF
```

> [!NOTE]
> Unsigned `.app` bundles trigger macOS Gatekeeper on other machines. For public distribution, sign with `codesign` and notarize with `xcrun notarytool`.

---

## Windows

### Prerequisites

- Go `1.27+`, Node.js `22+`, `pnpm`
- **WebView2 Runtime** (preinstalled on Windows 11 and modern Windows 10)
- Build runs cleanly with standard PowerShell or Command Prompt (no Visual Studio C++ compiler required for Wails v3 on Windows).

### Embedded Windows Resources (`winres/` & `rsrc_windows_*.syso`)

LibraryOS embeds an app icon, `asInvoker` + `per monitor v2` DPI + Common Controls v6 + long-path-aware manifest, and `RT_VERSION` file metadata (`ProductName`, `FileDescription`, `FileVersion`, `Copyright`) via `rsrc_windows_amd64.syso` and `rsrc_windows_arm64.syso` at the repository root. Every Windows build (`windows:build`, `windows:cross`, `windows:docker`, or direct `go build`) links them automatically.

After editing [winres/icon.png](../winres/icon.png) or [winres/winres.json](../winres/winres.json) (e.g., bumping the version), regenerate both `.syso` files:

```bash
go run github.com/tc-hib/go-winres@v0.3.3 make --in winres/winres.json --arch amd64,arm64
```

> [!NOTE]
> Embedded metadata and an `asInvoker` manifest help reduce bare-binary heuristic false positives, but Windows SmartScreen still warns on unsigned executables. Public releases should be code-signed (e.g., Azure Trusted Signing, Certum OSS, or an OV/EV cert).

### Build Command (PowerShell)

```powershell
# Build frontend first
Set-Location frontend
pnpm install
pnpm run build
Set-Location ..

# Build GUI executable without a console window
go build -tags production -ldflags="-H windowsgui -s -w" -o dist\libraryos.exe .
```

### Cross-Compiling Windows via Docker / Podman

Reuses the shared `frontend` stage in [Dockerfile.linux](../building/Dockerfile.linux) and skips the Ubuntu/GTK stage completely (`--target export-windows`), requiring zero host Go/Node/pnpm setup:

```bash
wails3 task windows:docker             # Windows amd64 -> dist/libraryos.exe
wails3 task windows:docker ARCH=arm64  # Windows arm64 -> dist/libraryos-arm64.exe
```

### Cross-Compiling Windows from Linux/macOS (Host Toolchain)

Because Wails v3 uses native Windows APIs via Go syscalls rather than CGo, you can often produce `libraryos.exe` directly from Linux/macOS after building `frontend/dist`:

```bash
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 \
  go build -tags production -ldflags="-H windowsgui -s -w" -o dist/libraryos.exe .
```

> [!TIP]
> Always test a cross-compiled `libraryos.exe` on a real Windows machine before releasing it — native dialogs, drag-and-drop, and `rundll32` external launching should be verified on Windows itself.

---

## Android (Preview Port)

Wails `v3.2.0` supports Android as a native target by compiling Go to `libwails.so` (`-buildmode=c-shared`) and hosting the React frontend inside Android WebView via the project scaffold in [`building/android/`](../building/android/).

### What's wired up
- [main_android.go](../main_android.go) (`//go:build android`) registers `main` via `application.RegisterAndroidMain(main)`.
- [internal/paths/paths.go](../internal/paths/paths.go) resolves `android` data storage to `os.UserHomeDir()` (which Wails sets to Android's private app files directory).
- [internal/library/service.go](../internal/library/service.go) forces **managed copy** on Android imports so files copied from SAF into Android's cache directory are persisted inside app storage, and returns a clear message for watched folders.
- [internal/profile/service.go](../internal/profile/service.go) writes JSON backups directly into `<app_files>/LibraryOS/backups/` on Android (no save dialog).
- [internal/launcher/launcher.go](../internal/launcher/launcher.go) returns an explicit message on Android until `ACTION_VIEW` Intent launching is added.
- [building/android/](../building/android/) carries the Gradle project (`applicationId = "dev.libraryos.app"`, dark theme colors, LibraryOS launcher icons, magic-byte image sniffing + `/local/comic/{id}/pages` JSON MIME override in `WailsPathHandler.java`, `application/javascript` MIME handling for `.js`/`.mjs` under `/wails/` in `MainActivity.java`, and hardware Back button forwarding via `window.__libraryosHandleBack`).
- Uses official `@wailsio/runtime@3.2.0` and generated `frontend/bindings/` (bundled directly by Vite), so Android's `@JavascriptInterface` `window.wails` bridge is never overwritten.
- Mobile UX: safe-area insets (`viewport-fit=cover` + `#root` / `ReaderShell` padding), compact icon tabs in `TopBar.tsx`, mobile search bar in `LibraryView.tsx`, touch tap-to-turn zones in `FoliateReader.tsx` and `PdfReader.tsx`, and Android-aware `ImportModal.tsx` / `QuickMenu.tsx` (hides desktop-only folder watching, drag-and-drop hints, keyboard shortcuts, and Close App).

### Build Commands

On **NixOS** (provisions JDK 21, Gradle 9, Android SDK 36, and NDK `26.3.11579264`):

```bash
nix-shell building/shell-android.nix --run ./building/build-android.sh
```

On other systems with `ANDROID_HOME` and `ANDROID_NDK_HOME` set:

```bash
./building/build-android.sh                # arm64-v8a debug APK (physical phones)
./building/build-android.sh --amd64        # x86_64 debug APK (emulators)
./building/build-android.sh --fat          # universal arm64 + x86_64 APK
./building/build-android.sh --release      # release APK (uses ANDROID_KEYSTORE_FILE if set)
```

> [!NOTE]
> Current preview limitations on Android:
> - `Open Externally` and folder watching are not supported yet (use **Import Files**; files are copied into private app storage automatically).
> - Android's `WailsPathHandler` currently returns full `200 OK` bodies without HTTP Range slicing, so very large PDFs and audiobooks use more memory than on desktop.

---

## `wails3 dev` (Live Reload)

```bash
# On NixOS (inside shell.nix)
nix-shell --run "wails3 dev"

# On macOS / Windows / other Linux distros
wails3 dev
```

`wails3 dev` watches `*.go` files, regenerates `frontend/bindings/`, rebuilds `bin/libraryos-dev`, starts Vite on port `9245` with HMR, and launches the desktop window.

---

## Post-Build Verification Checklist

Before distributing any binary, test it with **network disconnected**:
- [ ] App launches without `"Wails runtime unavailable"` errors
- [ ] Importing an `.epub`, `.pdf`, `.cbz`, or `.md` file works (both in-place and copy-to-library)
- [ ] Built-in reader opens EPUB/PDF smoothly (Range streaming & local `pdf.js` worker)
- [ ] Ratings, short reviews, bookshelves, custom colors, and custom top-left icon persist across restarts
- [ ] **Sort** and **Collections** dropdowns render with the active dark theme
- [ ] JSON backup export/import succeeds
