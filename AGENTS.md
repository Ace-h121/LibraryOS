# LibraryOS Project Rules

## Wails v3 (Official Workflow Only)
- Always use the official Wails `v3.2.0` workflow: `@wailsio/runtime` (bundled via Vite) and generated TypeScript bindings in `frontend/bindings/`.
- Do **not** replace generated bindings with hand-written `Call.ByName` string RPCs or dynamic `import('/wails/runtime.js')` loaders.
- Whenever you add, remove, or change an exported Go service method or struct, regenerate bindings before building:
  ```bash
  wails3 generate bindings -ts -clean=true -d frontend/bindings
  ```
- Register backend services with `application.NewService(...)` in `main.go`.
- Stream binary files (books, comic pages, covers, avatars, brand icons) over `/local/*` HTTP routes in `internal/server/media.go`, never through JSON IPC.

## Documentation
- Whenever you make large changes (new features, format readers, build pipelines, platform ports, or architecture shifts), update the matching files in `docs/` (`README.md`, `getting-started.md`, `architecture.md`, `code-flow.md`, `building.md`, `android.md`) and root `README.md` in the same change.

## Platform & Build Invariants
- **NixOS:** Use `shell.nix` (`building/shell-android.nix` for Android) rather than creating a `flake.nix`.
- **Node.js:** Keep build scripts and docs requiring **Node.js `>= 22.13`** (`pdfjs-dist 5` / `vite 6`).
- **Pure-Go core:** Keep `internal/` free of CGo so Windows `CGO_ENABLED=0` cross-builds (`building/build-windows-cross.sh`, `building/build-windows-docker.sh`) keep working.
- **Offline-first:** Do not add CDN assets, external network requirements, or telemetry.
- **Security:** Never interpolate shell strings in `exec.Command`, and keep `/local/*` routes resolving SQLite IDs only (never raw filesystem paths).

## Android-Specific Guardrails
- Keep `namespace = 'com.wails.app'` in `building/android/app/build.gradle` (Wails v3's exported JNI symbols are hardcoded to `Java_com_wails_app_WailsBridge_*`). The device package ID is controlled by `applicationId = "dev.libraryos.app"`.
- AGP `9.0.1` requires **Gradle `>= 9.1.0`** (`gradle_9` in `building/shell-android.nix`, or `./gradlew` `9.2.1`).
- Serve `.js`/`.mjs` paths under `/wails/` with `Content-Type: application/javascript` in `MainActivity.java`, and keep magic-byte MIME sniffing for extensionless `/local/*` media endpoints in `WailsPathHandler.java`.
- Never overwrite `window.wails` on Android (it is the Java `@JavascriptInterface` host object carrying `invoke`/`invokeAsync`).
- Android imports must force managed copy (`copyToManaged = true`) so books moved out of the temporary SAF cache directory persist offline.

## Code Style & Verification
- Add concise comments explaining *why*, not just *what*.
- Do not modify files inside `node_modules/foliate-js`.
- Verify changes against the affected targets before finishing (`go test -count=1 ./internal/...`, `cd frontend && pnpm run build`, and relevant desktop/Windows/Android builds).
