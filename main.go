package main

import (
	"embed"
	"log"
	"net"
	"net/http"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"libraryos/internal/db"
	"libraryos/internal/library"
	"libraryos/internal/metadata"
	"libraryos/internal/paths"
	"libraryos/internal/profile"
	"libraryos/internal/server"
	"libraryos/internal/settings"
)

// Embed the compiled Vite frontend bundle so the binary runs completely offline
// without any external static files or CDN dependencies.
//
//go:embed all:frontend/dist
var assets embed.FS

func main() {
	// 1. Resolve and create OS-standard local data directories:
	//    - Linux:   $XDG_DATA_HOME/LibraryOS (or ~/.local/share/LibraryOS)
	//    - macOS:   ~/Library/Application Support/LibraryOS
	//    - Windows: %AppData%\LibraryOS
	appPaths, err := paths.Resolve("")
	if err != nil {
		log.Fatalf("failed to resolve app paths: %v", err)
	}

	// 2. Open the embedded pure-Go SQLite database in WAL mode and run migrations.
	conn, err := db.Open(appPaths.DBPath)
	if err != nil {
		log.Fatalf("failed to open database: %v", err)
	}
	defer conn.Close()

	// 3. Create the local media streaming handler (/local/book/{id}, /local/comic/{id}/*,
	//    /local/audio/{id}/chapters, /local/cover/{id}, /local/avatar, and /local/brand-icon).
	//    Only IDs stored in SQLite are resolved to disk paths.
	mediaHandler := server.NewMediaHandler(conn, appPaths.Covers, appPaths.Avatar)

	// Start a loopback-only HTTP server so WebKitGTK's <audio> streams via HTTP/1.1 Range
	// requests instead of failing on custom `wails://` URLs.
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		log.Fatalf("failed to start local audio listener: %v", err)
	}
	defer ln.Close()
	mediaBaseURL := "http://" + ln.Addr().String()
	go func() {
		_ = http.Serve(ln, mediaHandler.Middleware(http.NotFoundHandler()))
	}()

	// Declared ahead of time so the dialog hook closures below can reference `app`
	// once application.New returns.
	var app *application.App

	// 4. Construct bound backend services with native OS dialog hooks.
	//    Passing hooks keeps service packages free of GUI dependencies so
	//    unit tests run headlessly without a window.
	settingsSvc := settings.NewService(conn, appPaths.Avatar, settings.DialogHooks{
		PickImage: func() (string, error) {
			return pickSingleFile(app, "Choose Top-Left Brand Icon", "Images", "*.jpg;*.jpeg;*.png;*.webp;*.gif;*.svg")
		},
	})

	librarySvc := library.NewService(conn, appPaths, library.DialogHooks{
		PickFiles: func() ([]string, error) {
			return app.Dialog.OpenFile().
				SetTitle("Import Digital Books").
				CanChooseFiles(true).
				CanChooseDirectories(false).
				AddFilter("Digital Books", metadata.SupportedFileFilterPattern()).
				AddFilter("All Files", "*.*").
				PromptForMultipleSelection()
		},
		PickFolder: func() (string, error) {
			return app.Dialog.OpenFile().
				SetTitle("Choose Library Folder to Watch").
				CanChooseFiles(false).
				CanChooseDirectories(true).
				PromptForSingleSelection()
		},
		PickImage: func() (string, error) {
			return pickSingleFile(app, "Choose Cover Image", "Images", "*.jpg;*.jpeg;*.png;*.webp;*.gif")
		},
	})

	librarySvc.SetMediaBaseURL(mediaBaseURL)

	profileSvc := profile.NewService(conn, appPaths, profile.DialogHooks{
		PickImage: func() (string, error) {
			return pickSingleFile(app, "Choose Profile Avatar", "Images", "*.jpg;*.jpeg;*.png;*.webp;*.gif")
		},
		PickSaveBackup: func() (string, error) {
			return app.Dialog.SaveFile().
				SetFilename("libraryos-backup.json").
				AddFilter("JSON Backup", "*.json").
				PromptForSingleSelection()
		},
		PickOpenBackup: func() (string, error) {
			return pickSingleFile(app, "Import LibraryOS Backup", "JSON Backup", "*.json")
		},
	})

	// 5. Initialize the Wails v3 application with our embedded assets,
	//    streaming middleware, and bound Go services.
	app = application.New(application.Options{
		Name:        "LibraryOS",
		Description: "Offline-first SteamOS-style digital book library and reader",
		Services: []application.Service{
			application.NewService(librarySvc),
			application.NewService(profileSvc),
			application.NewService(settingsSvc),
		},
		Assets: application.AssetOptions{
			// BundledAssetFileServer serves both our embedded frontend AND `/wails/runtime.js`,
			// which exposes `window.wails.Call.ByName` and `window.wails.Events` to the UI.
			// (AssetFileServerFS alone does NOT serve `/wails/runtime.js`.)
			Handler:    application.BundledAssetFileServer(assets),
			Middleware: mediaHandler.Middleware,
		},
	})

	// 6. Create the main desktop window styled to match the SteamOS dark background
	//    so there is no bright white flash before React mounts.
	mainWindow := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "LibraryOS",
		Width:            1280,
		Height:           800,
		MinWidth:         960,
		MinHeight:        640,
		EnableFileDrop:   true,
		BackgroundColour: application.NewRGB(14, 20, 27), // #0e141b
	})

	// 7. Handle OS-level file drag-and-drop onto the window.
	//    Uses the user's default import mode setting (reference vs managed copy),
	//    then emits a frontend event so the UI refreshes immediately.
	mainWindow.OnWindowEvent(events.Common.WindowFilesDropped, func(e *application.WindowEvent) {
		dropped := e.Context().DroppedFiles()
		if len(dropped) == 0 {
			return
		}
		mode, _ := settingsSvc.Get("default_import_mode")
		res, importErr := librarySvc.ImportFiles(dropped, mode == db.StorageManaged)

		errText := ""
		if importErr != nil {
			errText = importErr.Error()
		}
		app.Event.Emit("library:files-imported", map[string]any{
			"result": res,
			"error":  errText,
		})
	})

	if err := app.Run(); err != nil {
		log.Fatalf("application exited with error: %v", err)
	}
}

func pickSingleFile(app *application.App, title, filterName, pattern string) (string, error) {
	return app.Dialog.OpenFile().
		SetTitle(title).
		CanChooseFiles(true).
		CanChooseDirectories(false).
		AddFilter(filterName, pattern).
		PromptForSingleSelection()
}
