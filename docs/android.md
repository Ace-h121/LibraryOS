# Android Port Guide & Change Log

LibraryOS runs natively on Android using **Wails `v3.2.0`** (`-buildmode=c-shared` compiling Go to `libwails.so`, hosted inside an Android WebView via `WebViewAssetLoader` with zero open network ports).

This document lists **every change required** to support Android alongside Linux, macOS, and Windows, why each change exists, and how to build, install, and debug the APK.

---

## Quick Architecture Overview

```mermaid
flowchart LR
    UI["React/Vite UI\n(frontend/dist)"] --> WV["Android WebView\n(MainActivity.java)"]
    WV -->|"GET /wails/runtime.js\n(application/javascript)"| Intercept["shouldInterceptRequest"]
    WV -->|"GET /local/*\n(MIME sniffing + cache)"| Handler["WailsPathHandler.java"]
    WV -->|"window.wails.invokeAsync"| JNI["WailsJSBridge -> JNI\n(libwails.so)"]
    Intercept --> Go["Go Backend\n(main_android.go + internal/)"]
    Handler --> Go
    JNI --> Go
    Go --> Sandbox["Private App Storage\n<app_files>/LibraryOS/"]
```

---

## 1. Go Backend Changes

| File | Change | Why it's needed |
| :--- | :--- | :--- |
| [main_android.go](../main_android.go) *(new)* | Calls `application.RegisterAndroidMain(main)` under `//go:build android`. | Android loads Go as a shared library (`libwails.so`), so `main()` is not called automatically by the OS loader. Ignored on desktop builds. |
| [internal/paths/paths.go](../internal/paths/paths.go) | Added `case "android":` returning `os.UserHomeDir()`. | Wails v3 sets `HOME` to Android's private app files directory (`getStoragePath`). All data (`library.db`, `covers/`, `books/`, `avatars/`, `backups/`) stays inside the app sandbox. |
| [internal/library/service.go](../internal/library/service.go) | Forces `copyToManaged = true` inside `ImportFiles()` on Android; returns an explicit error in `PickAndAddWatchedFolder()`. | Wails's Android SAF picker copies selected files into a temporary **cache directory** that Android can wipe. Copying into `books/` keeps imported books permanent. Arbitrary directory watching isn't supported via SAF tree URIs yet. |
| [internal/profile/service.go](../internal/profile/service.go) | `ExportBackupWithDialog()` writes timestamped JSON files directly to `<app_files>/LibraryOS/backups/` on Android. | Android has no save-file dialog that returns a raw filesystem path. |
| [internal/launcher/launcher.go](../internal/launcher/launcher.go) | Added `case "android":` returning an explicit error. | Desktop launchers (`xdg-open`, `open`, `rundll32`) don't exist on Android; external launching requires an `ACTION_VIEW` Intent + `FileProvider`. |

---

## 2. Frontend Changes (Desktop Unchanged)

### Runtime Bridge & Platform Detection
- **[frontend/src/main.tsx](../frontend/src/main.tsx)**
  Stores the dynamically imported `/wails/runtime.js` module on `window.__libraryosWails` and skips overwriting `window.wails` when `window.wails?.invokeAsync` is present.
  *Why:* On Android, `window.wails` is a Java `@JavascriptInterface` host object (`WailsJSBridge`). Spreading `{ ...window.wails, ...mod }` drops its non-enumerable native methods (`invoke`, `invokeAsync`, `log`, `platform`, `isDebug`).
- **[frontend/src/lib/api.ts](../frontend/src/lib/api.ts)**
  - Added `getRuntime()` (`window.__libraryosWails ?? window.wails`) for all RPC, event, window, and quit calls.
  - Exported `isAndroidPlatform()` (checks `typeof window.wails?.invokeAsync === 'function'`).
  - Declared `window.__libraryosHandleBack` for native Back button routing.

### Mobile Layout, Safe Areas & Touch Controls
- **[frontend/index.html](../frontend/index.html)** — added `viewport-fit=cover` to the viewport meta tag.
- **[frontend/src/index.css](../frontend/src/index.css)** — added `env(safe-area-inset-*)` padding (with `box-sizing: border-box`) once on `#root` so notches and gesture navigation bars don't overlap the UI.
- **[frontend/src/components/TopBar.tsx](../frontend/src/components/TopBar.tsx)** — compact `h-14 sm:h-16`, tightened padding/gaps, hid brand text below `sm`, hid nav tab labels below `md`, and hid the `Settings` icon below `sm` (still reachable via Quick Menu) so everything fits down to ~320px width.
- **[frontend/src/lib/theme.ts](../frontend/src/lib/theme.ts)** — wrapped grid minimums in `min(..., 100%)` (e.g., `minmax(min(380px, 100%), 1fr)`) so `LibraryView` and `CollectionsView` never overflow horizontally at any card density on narrow phones.
- **[frontend/src/components/SteamSelect.tsx](../frontend/src/components/SteamSelect.tsx)** & **[frontend/src/components/AddToBookshelfButton.tsx](../frontend/src/components/AddToBookshelfButton.tsx)** — clamped popover/dropdown widths to `max-w-[calc(100vw-2rem)]` and switched `SteamSelect` menus to `left-0 sm:right-0 sm:left-auto` so wrapped dropdowns don't clip off-screen.
- **[frontend/src/components/HeroBanner.tsx](../frontend/src/components/HeroBanner.tsx)**, **[frontend/src/components/BookCarousel.tsx](../frontend/src/components/BookCarousel.tsx)**, **[frontend/src/views/HomeView.tsx](../frontend/src/views/HomeView.tsx)**, **[frontend/src/views/CollectionsView.tsx](../frontend/src/views/CollectionsView.tsx)**, **[frontend/src/views/ProfileView.tsx](../frontend/src/views/ProfileView.tsx)**, **[frontend/src/views/SettingsView.tsx](../frontend/src/views/SettingsView.tsx)**, & **[frontend/src/components/AppearanceSettings.tsx](../frontend/src/components/AppearanceSettings.tsx)** — tightened mobile padding (`px-4 sm:px-8`, `p-4 sm:p-6`), scaled headings (`text-2xl sm:text-3xl`), hid desktop carousel chevrons on `< sm`, and made profile avatar controls reachable via `group-focus-within`.
- **[frontend/src/views/LibraryView.tsx](../frontend/src/views/LibraryView.tsx)** — added a `md:hidden` search bar with clear button (since `TopBar`'s search bar hides below `md`) and compact mobile padding (`px-4 sm:px-8`).
- **[frontend/src/views/ItemDetailView.tsx](../frontend/src/views/ItemDetailView.tsx)** — responsive hero padding (`px-4 sm:px-8`) and slightly smaller cover on narrow phones (`h-[200px] w-[134px] sm:h-[250px] sm:w-[168px]`).
- **[frontend/src/components/ImportModal.tsx](../frontend/src/components/ImportModal.tsx)** — on Android, locks storage mode to managed copy with a short explanation and hides unsupported **Watch a Folder**, **Rescan**, and drag-and-drop hints.
- **[frontend/src/components/QuickMenu.tsx](../frontend/src/components/QuickMenu.tsx)** — added `max-w-[90vw]` and hides desktop-only rescan, keyboard shortcuts, fullscreen, and Close App controls on Android.
- **[frontend/src/App.tsx](../frontend/src/App.tsx)** — skips desktop drag-and-drop listeners on Android, passes `onSearchChange` to `LibraryView`, and registers `window.__libraryosHandleBack` to handle the Android Back button:
  1. Close open reader (or its TOC/typography drawer) via synthetic `Escape` event
  2. Close `ImportModal`
  3. Close `QuickMenu`
  4. Navigate `detail → prevView`, or any non-`home` view `→ home`
  5. Return `false` only on `home` so Android exits normally
- **[frontend/src/reader/ReaderShell.tsx](../frontend/src/reader/ReaderShell.tsx)** — safe-area top/bottom padding and tighter header padding (`px-2.5 sm:px-4`).
- **[frontend/src/reader/FoliateReader.tsx](../frontend/src/reader/FoliateReader.tsx)** — touch tap-to-turn zones inside each chapter iframe (left 25% = prev, right 25% = next; ignores links, buttons, inputs, and active text selections).
- **[frontend/src/reader/PdfReader.tsx](../frontend/src/reader/PdfReader.tsx)** — touch tap-to-turn zones, `max-w-full` canvas scaling, compact padding (`p-2 sm:p-6`), and wrapping bottom pagination/zoom bar.

---

## 3. Android Gradle Project (`building/android/`)

Scaffolded from Wails `v3.2.0`'s `internal/commands/build_assets/android` template with these customizations:

| File | Change | Why it's needed |
| :--- | :--- | :--- |
| [building/android/app/build.gradle](../building/android/app/build.gradle) | Set `applicationId = "dev.libraryos.app"` and `versionName = "0.1.0"`. Kept `namespace = 'com.wails.app'`. | Unique app ID on devices while matching Wails v3's hardcoded JNI export names (`Java_com_wails_app_WailsBridge_*`). |
| [strings.xml](../building/android/app/src/main/res/values/strings.xml) | Set `app_name` to `LibraryOS`. | Displays the real app name in Android's launcher and recents. |
| [colors.xml](../building/android/app/src/main/res/values/colors.xml) | Set SteamOS Classic colors (`#0E141B`, `#66C0F4`, `#1A9FFF`). | Matches status bar, navigation bar, and startup window background to the dark UI. |
| `app/src/main/res/mipmap-*/ic_launcher*.png` | Replaced template icons with resized versions (`48`, `72`, `96`, `144`, `192` px) of [winres/icon.png](../winres/icon.png). | Consistent app icon across Android and Windows. |
| [MainActivity.java](../building/android/app/src/main/java/com/wails/app/MainActivity.java) | 1. In `shouldInterceptRequest`, serve `.js`/`.mjs` under `/wails/` with `Content-Type: application/javascript` (skipping the `{"ok":false` JSON error check).<br>2. In `onBackPressed()`, call `window.__libraryosHandleBack()` before falling back to `webView.goBack()` / exit. | 1. Android WebView blocks ES `import('/wails/runtime.js')` when served with Wails's hardcoded `application/json` header.<br>2. Prevents Back from immediately killing the app while reading or browsing. |
| [WailsPathHandler.java](../building/android/app/src/main/java/com/wails/app/WailsPathHandler.java) | Added explicit `application/json` MIME for `/local/comic/{id}/pages`, magic-byte sniffing (`JPEG`, `PNG`, `GIF`, `WebP`, `BMP`, `AVIF`, `SVG`) for extensionless image routes, and `Cache-Control: public, max-age=86400` on covers/comic pages. | Wails's `getAssetMimeType()` only checks file extensions; LibraryOS's `/local/*` endpoints use SQLite IDs without extensions. |

---

## 4. Build Tooling, Nix & `.gitignore`

- **[building/build-android.sh](../building/build-android.sh)** *(new)*
  1. Builds `frontend/dist` (`pnpm install` + `pnpm run build`).
  2. Locates the Android NDK LLVM toolchain (`ANDROID_NDK_HOME` or `$ANDROID_HOME/ndk/*`) and compiles `libwails.so` (`CGO_ENABLED=1 GOOS=android -buildmode=c-shared`).
  3. Prefers system `gradle` only when version is **`>= 9.1`** (otherwise falls back to `./gradlew`, which pins `9.2.1`), runs `assembleDebug` or `assembleRelease`, and copies the APK to `dist/`.
  Flags: `--arm64` (default), `--amd64`, `--fat`, `--release`, `--skip-frontend`.
- **[building/shell-android.nix](../building/shell-android.nix)** *(new)*
  NixOS dev shell providing Go, Node 22, `pnpm`, JDK 21, **`gradle_9`** (`9.8.2`), Android SDK 36, and NDK `26.3.11579264`.
- **[.gitignore](../.gitignore)**
  Ignores generated outputs: `building/android/app/src/main/jniLibs/`, `building/android/app/build/`, and `building/android/.gradle/`.

---

## 5. Building, Installing & Debugging

### Build
```bash
# NixOS
nix-shell building/shell-android.nix --run ./building/build-android.sh

# Other OSes (with ANDROID_HOME and ANDROID_NDK_HOME set)
./building/build-android.sh                # arm64-v8a debug APK (physical phones)
./building/build-android.sh --amd64        # x86_64 debug APK (emulators)
./building/build-android.sh --fat          # universal arm64 + x86_64 APK
./building/build-android.sh --release      # release APK (uses ANDROID_KEYSTORE_FILE if set)
```

### Install & Launch
```bash
~/Android/Sdk/platform-tools/adb install -r dist/libraryos-debug.apk
~/Android/Sdk/platform-tools/adb shell am start -n dev.libraryos.app/com.wails.app.MainActivity
```

### Logs & Troubleshooting
```bash
~/Android/Sdk/platform-tools/adb logcat -d -s Wails WailsActivity WailsJSBridge chromium | tail -n 60
```

| Error | Fix |
| :--- | :--- |
| `Minimum supported Gradle version is 9.1.0` | Use `gradle_9` (already set in `shell-android.nix`) or `./gradlew` (`9.2.1`). |
| `FileNotFoundException: .../debug-mergeJavaRes/zip-cache/...` | Run `gradle -p building/android clean assembleDebug` to clear stale incremental caches. |
| `Wails runtime unavailable` inside APK | Verify `MainActivity.java` serves `/wails/runtime.js` as `application/javascript` and `main.tsx` doesn't overwrite `window.wails` when `invokeAsync` exists. |
| `permission denied` editing copied template files | Files copied from Go's module cache start as `0444`; run `chmod -R u+w building/android`. |

---

## 6. Known Limitations & Future Improvements

- **HTTP Range streaming**: `WailsPathHandler.java` currently buffers full asset responses (`200 OK`) without `206 Partial Content` Range slicing, so very large PDFs use more memory than on desktop.
- **External launcher**: `launcher.go` needs an Android `ACTION_VIEW` Intent (with `FileProvider`) to open unsupported formats in external reader apps.
- **Backup sharing**: exported backups are written to `<app_files>/LibraryOS/backups/`; wiring Android's share sheet (`ACTION_SEND`) would make exporting off-device easier.
- **Reader touch polish**: add pinch-to-zoom / swipe gestures in `PdfReader.tsx` and portrait-tuned card/carousel sizing for small phones.
- **F-Droid / release signing**: configure `ANDROID_KEYSTORE_FILE` (plus password/alias env vars) for signed releases; see [docs/building.md](building.md) for distribution options (GitHub Releases + Obtainium, IzzyOnDroid, or F-Droid).
