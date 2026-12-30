# Frontend Code Flow & Cheat Sheet (`frontend/src/`)

Task-oriented guide to the **React 19 + TypeScript + Tailwind CSS v4 frontend** and built-in offline readers. See [Backend Code Flow](code-flow-backend.md) for the Go services, or [Code Flow Hub](code-flow.md) for how both sides meet.

---

## "Where Do I Edit X?" Cheat Sheet

| If you want to change… | Open this file | Notes |
| :--- | :--- | :--- |
| App state, navigation, keyboard shortcuts (`/`, `Tab`, `Esc`), drag-and-drop toast | [`src/App.tsx`](../frontend/src/App.tsx) | Central controller fetching snapshots via generated bindings |
| How frontend calls Go functions | `frontend/bindings/libraryos/internal/*/service.js` | Official Wails v3 generated bindings (never hand-edit) |
| TypeScript structs matching Go models | [`src/types/models.ts`](../frontend/src/types/models.ts) | Re-exports generated Go models + `ReaderPrefs` / `ReaderFontFamily` |
| Fullscreen toggle (Wayland GTK4 + Wails fallback) | [`src/lib/window.ts`](../frontend/src/lib/window.ts) | Standard Fullscreen API with `@wailsio/runtime` fallback |
| Theme presets, colors, card size, corner radius, brand name | [`src/lib/theme.ts`](../frontend/src/lib/theme.ts) | Drives `--steam-*` CSS custom properties live |
| Global CSS tokens, focus rings, card hover glow, scrollbars | [`src/index.css`](../frontend/src/index.css) | Tailwind v4 `@import "tailwindcss"` + theme vars |
| Bundled offline fonts (OpenDyslexic) | [`src/main.tsx`](../frontend/src/main.tsx) + [`FoliateReader.tsx`](../frontend/src/reader/FoliateReader.tsx) | CSS imports for UI/`TextReader`; `?inline` data URIs for `foliate-js` iframes |
| Format badge colors, duration/byte formatting, relative dates, status chips | [`src/lib/format.ts`](../frontend/src/lib/format.ts) | Includes `formatDuration()`, `isAudioFormat()`, `formatBadgeClass()` |
| Top bar navigation, search box, or logo/title layout | [`src/components/TopBar.tsx`](../frontend/src/components/TopBar.tsx) + [`BrandIcon.tsx`](../frontend/src/components/BrandIcon.tsx) | Responsive breakpoints (`lg:` labels, `xl:` inline search) |
| Home hero banner or horizontal shelf rows | [`src/views/HomeView.tsx`](../frontend/src/views/HomeView.tsx) + [`HeroBanner.tsx`](../frontend/src/components/HeroBanner.tsx) + [`BookCarousel.tsx`](../frontend/src/components/BookCarousel.tsx) | Shows *Listen Now* / `Headphones` for audiobooks |
| Library filtering, sorting, mobile search, or shelf header | [`src/views/LibraryView.tsx`](../frontend/src/views/LibraryView.tsx) + [`SteamSelect.tsx`](../frontend/src/components/SteamSelect.tsx) | Status list comes from `LibraryService.GetCapabilities()` |
| Bookshelf creation & quick-add workflows | [`CollectionsView.tsx`](../frontend/src/views/CollectionsView.tsx) + [`AddToBookshelfButton.tsx`](../frontend/src/components/AddToBookshelfButton.tsx) + [`AddBooksToShelfModal.tsx`](../frontend/src/components/AddBooksToShelfModal.tsx) | Popovers clamped for narrow screens |
| Book detail page, metadata modal, ratings, or review box | [`ItemDetailView.tsx`](../frontend/src/views/ItemDetailView.tsx) + [`EditMetaModal.tsx`](../frontend/src/components/EditMetaModal.tsx) + [`ReviewEditor.tsx`](../frontend/src/components/ReviewEditor.tsx) + [`StarRating.tsx`](../frontend/src/components/StarRating.tsx) | Max review length comes from `GetCapabilities()` |
| Quick Access menu (`Tab`), Fullscreen / Close App, shortcuts list | [`src/components/QuickMenu.tsx`](../frontend/src/components/QuickMenu.tsx) | Hides desktop-only items on Android |
| Appearance customization studio | [`src/components/AppearanceSettings.tsx`](../frontend/src/components/AppearanceSettings.tsx) | Presets, color pickers, custom brand icon, live preview |
| Import modal & Android-aware copy behavior | [`src/components/ImportModal.tsx`](../frontend/src/components/ImportModal.tsx) | Uses `System.IsAndroid()` from `@wailsio/runtime` |
| Profile stats, avatar, backup export/import | [`src/views/ProfileView.tsx`](../frontend/src/views/ProfileView.tsx) | Single local profile (`id = 1`) |
| Settings, watched folders, external app overrides | [`src/views/SettingsView.tsx`](../frontend/src/views/SettingsView.tsx) | Format list comes from `GetCapabilities()` |
| Shared reader chrome, TOC drawer, font/theme popover | [`src/reader/ReaderShell.tsx`](../frontend/src/reader/ReaderShell.tsx) | Routes items to Foliate/PDF/Text/Audio engines; debounces progress (1.2s) |
| EPUB / MOBI / AZW3 / FB2 / CBZ / CBT / CBR reading | [`src/reader/FoliateReader.tsx`](../frontend/src/reader/FoliateReader.tsx) + [`tarLoader.ts`](../frontend/src/reader/tarLoader.ts) | Dark/sepia/light CSS, `--theme-bg-color`, OpenDyslexic, iframe keys & touch zones |
| PDF zoom, page jump, page-1 cover thumbnail | [`src/reader/PdfReader.tsx`](../frontend/src/reader/PdfReader.tsx) | `pdfjs-dist` with local `?url` worker |
| Plain text / Markdown / sanitized HTML reading | [`src/reader/TextReader.tsx`](../frontend/src/reader/TextReader.tsx) | `marked` + `DOMPurify`, scroll progress |
| Audiobook playback, chapters, seek bar, speed, sleep timer | [`src/reader/AudioReader.tsx`](../frontend/src/reader/AudioReader.tsx) | Loopback `GetMediaBaseURL()` + `/local/audio/{id}/chapters` + Blob fallback |

---

## Visual Component Tree

Think of the frontend as a **single in-memory controller (`App.tsx`)** that fetches snapshots from Go, stores them in React state (`useState`), and passes data *down* plus callbacks *up* to pure display views.

```mermaid
flowchart TD
    Main["main.tsx<br/>mounts React + OpenDyslexic CSS"] --> App["App.tsx<br/>state controller + shortcuts + drag/drop + toast"]
    App --> TopBar["TopBar.tsx<br/>BrandIcon, nav tabs, search, Add Books, Quick Menu"]
    App --> Views{"Active view"}
    App --> ImportModal["ImportModal.tsx"]
    App --> QuickMenu["QuickMenu.tsx<br/>stats, actions, Fullscreen & Close App"]
    App --> ReaderShell["ReaderShell.tsx<br/>(fullscreen overlay + debounced progress)"]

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
    SettingsView --> Appearance["AppearanceSettings.tsx<br/>presets, colors, BrandIcon, preview"]

    ReaderShell --> Foliate["FoliateReader.tsx<br/>EPUB / MOBI / AZW3 / FB2 / CBZ / CBT / CBR"]
    ReaderShell --> Pdf["PdfReader.tsx<br/>pdfjs-dist w/ local worker"]
    ReaderShell --> Text["TextReader.tsx<br/>TXT / MD / sanitized HTML"]
    ReaderShell --> Audio["AudioReader.tsx<br/>MP3 / M4A / M4B + chapters"]
```

---

## Key Frontend Flows

### 1. Startup & Single Source of Truth

```mermaid
sequenceDiagram
    participant App as App.tsx
    participant Go as Wails Bindings (Go)
    participant DOM as document.documentElement

    App->>Go: Promise.all([ListItems, ListCollections, GetProfile, GetStats, GetAll, ListWatchedFolders, GetCapabilities])
    Go-->>App: Typed snapshots + format lists, statuses, maxReviewLength
    App->>DOM: applyAppearanceToDOM(appearance) sets --steam-* CSS vars
```

### 2. Opening a Book or Audiobook

```mermaid
sequenceDiagram
    participant User
    participant Shell as ReaderShell.tsx
    participant Engine as Foliate / PDF / Text / Audio
    participant Go as Backend HTTP / Bindings

    User->>Shell: Click "Read Now" / "Listen Now" / "Resume"
    Shell->>Go: MarkOpened(id) (unstarted -> reading)
    alt Audio (mp3/m4a/m4b)
        Engine->>Go: LibraryService.GetMediaBaseURL()
        Engine->>Go: <audio src="http://127.0.0.1:port/local/book/{id}"> (HTTP 206)
        Engine->>Go: GET /local/audio/{id}/chapters (same-origin)
    else Book / PDF / Comic / Text
        Engine->>Go: GET /local/book/{id} (or /local/comic/{id}/*)
    end
    Engine->>Shell: onProgress(loc, pct, pageCount)
    Shell->>Go: SaveReaderProgress (debounced 1.2s + flushed on close)
```

---

## Five Tricky Frontend Details Worth Knowing

1. **Live Theming (`theme.ts` + `index.css`)**
   Components reference CSS custom properties (`var(--steam-bg)`, `var(--steam-accent)`, `var(--steam-action)`, etc.). Updating a preset or color picker calls `applyAppearanceToDOM()` directly on `<html>` — instant live restyling with zero React re-render overhead.

2. **`foliate-js` Background Caching (`--theme-bg-color`)**
   `foliate-js`'s `paginator.js` copies the initial chapter background onto an outer `#background` layer behind margins and gutters. Setting `--theme-bg-color: ${t.bg};` on `:root` inside `buildBookCSS()` makes `setStyles()` repaint that outer layer live when switching Dark ↔ Sepia ↔ Light (no edits to `node_modules/foliate-js`).

3. **Reader Iframe Isolation & Inline Offline Fonts (`FoliateReader.tsx`)**
   - Each book chapter runs inside an isolated `<iframe>` (`blob:` URL). We listen to `foliate-js`'s `load` event to forward `ArrowLeft`, `ArrowRight`, `Escape`, and `F11` back out, and add touch tap-to-turn zones on phones.
   - Because `@font-face` rules in `index.css` don't cross into isolated `blob:` iframes reliably, OpenDyslexic's 4 latin `.woff2` files are imported with Vite `?inline` data URIs right inside `buildBookCSS()` — 100% offline with zero CORS issues.

4. **Why `SteamSelect.tsx` Exists**
   On Linux WebKitGTK, native HTML `<select>` popups ignore dark styling and render white-on-white. `SteamSelect` renders a pure React dropdown matching the active theme on every OS.

5. **Loopback `<audio>` & Clock-Gated Resume (`AudioReader.tsx`)**
   - `<audio>` resolves `LibraryService.GetMediaBaseURL()` to stream over real `http://127.0.0.1:<port>` HTTP `206` Range requests (WebKitGTK rejects custom `wails://` URLs for `<audio>`).
   - Chapters are fetched from the **same-origin** `/local/audio/{id}/chapters` route to avoid CORS against the loopback port.
   - Saved resume timestamps are deferred via `pendingSeekRef` until `onTimeUpdate` reports `!el.paused && el.currentTime > 0.1` so seeking never races GStreamer's `PAUSED` preroll.
