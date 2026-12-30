# Contributing & Common Recipes

## Code Style & Commenting Conventions

- **Explain *why*, not just *what*** — add brief comments above non-obvious choices (e.g., why WAL mode + single connection is used, why `BundledAssetFileServer` is required, why `PartialSHA256` reads only first/last 1 MiB).
- **Keep backend packages GUI-free** — pass native OS dialogs in via `DialogHooks` structs (see `internal/library/service.go` and `internal/profile/service.go`) so unit tests run headlessly.
- **Keep LibraryOS 100% offline** — never add CDN font links, remote analytics, or external API calls. Bundle workers and assets through Vite.
- **Avoid shell interpolation** — when launching external processes in Go, always pass arguments directly to `exec.Command`.

---

## Recipe 1: Adding a New Backend Method

1. Add an exported method on the relevant service struct (`library.Service`, `profile.Service`, or `settings.Service`).
   - Return JSON-serializable structs and `error`.
   - Use `internal/db/models.go` for any shared types.
2. Regenerate the official Wails TypeScript bindings and models:
   ```bash
   wails3 generate bindings -ts -clean=true -d frontend/bindings
   ```
3. Re-export any new Go model from [frontend/src/types/models.ts](../frontend/src/types/models.ts) if components need it, and call the generated service function directly from `frontend/bindings/libraryos/internal/<pkg>/service.js`.
4. Add a unit test in `internal/<pkg>/*_test.go` using `t.TempDir()` + `paths.Resolve(tmp)`.

---

## Recipe 2: Adding a New Book Format

### Pure metadata + external launch
1. Add the extension and MIME type to `SupportedExtensions` and `formatMime` in [internal/metadata/extract.go](../internal/metadata/extract.go).
   *(Both the `PickFiles` filter in `main.go` and the frontend's supported/external format list derive automatically from `SupportedExtensions` via `GetCapabilities()`.)*
2. Add a branch in `Extract()` with a pure-Go extractor in `internal/metadata/<format>.go` (gracefully falling back to filename title if parsing fails).
3. Add a badge color case in `formatBadgeClass()` in [frontend/src/lib/format.ts](../frontend/src/lib/format.ts).

### Built-in reading support
1. Add the format to `BuiltinReadableFormats` in [internal/metadata/extract.go](../internal/metadata/extract.go) — the frontend reads this list directly from `LibraryService.GetCapabilities()`.
2. Route it to an existing engine (`FOLIATE_FORMATS`, `TEXT_FORMATS`, `PdfReader`, or `AudioReader`) or add a new component inside `frontend/src/reader/` and mount it from `ReaderShell.tsx`.

---

## Recipe 3: Planned Post-MVP — Kiwix (`.zim`) Support

The schema is already extensible (`items.format` and `items.metadata_json`) for offline Kiwix archives:

1. Add pure-Go `github.com/stazelabs/gozim` (zero CGo) in a new `internal/metadata/zim.go` extractor to read Title, Description, Creator, Language, entry count, UUID, and embedded icon into `covers/`.
2. Register `.zim` in `SupportedExtensions` (NOT `BuiltinReadableFormats`).
3. Extend `internal/launcher/launcher.go` to auto-detect `kiwix-desktop` (with a custom path setting in `SettingsView`) and launch `.zim` archives externally.
4. Show a `Launch in Kiwix` button in `HeroBanner` and `ItemDetailView` when `item.format === 'zim'`.

---

## Pre-Commit / PR Checklist

- [ ] `go vet ./...` passes (inside `nix-shell` on NixOS)
- [ ] `go test -v ./internal/...` passes
- [ ] `cd frontend && pnpm run build` passes with zero TypeScript errors
- [ ] `nix-shell --run "go build -o /tmp/libraryos-check . && rm /tmp/libraryos-check"` compiles cleanly
- [ ] No external network URLs or CDN dependencies introduced
