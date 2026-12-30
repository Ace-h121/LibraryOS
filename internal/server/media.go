// Package server provides HTTP middleware for streaming locally indexed books,
// cover art, profile avatars, and custom brand icons to the Wails webview.
package server

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"libraryos/internal/metadata"
)

// MediaHandler serves /local/book/{id}, /local/cover/{id}, /local/avatar, and
// /local/brand-icon. It resolves IDs strictly through SQLite and never accepts
// raw filesystem paths.
type MediaHandler struct {
	db     *sql.DB
	covers string
	avatar string
}

// NewMediaHandler creates a MediaHandler bound to the SQLite database.
func NewMediaHandler(conn *sql.DB, coversDir, avatarDir string) *MediaHandler {
	return &MediaHandler{
		db:     conn,
		covers: coversDir,
		avatar: avatarDir,
	}
}

// Middleware intercepts /local/* routes and delegates everything else to next.
func (m *MediaHandler) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/local/") {
			next.ServeHTTP(w, r)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}

		switch {
		case strings.HasPrefix(r.URL.Path, "/local/book/"):
			m.serveBook(w, r, strings.TrimPrefix(r.URL.Path, "/local/book/"))
		case strings.HasPrefix(r.URL.Path, "/local/comic/"):
			m.serveComic(w, r, strings.TrimPrefix(r.URL.Path, "/local/comic/"))
		case strings.HasPrefix(r.URL.Path, "/local/cover/"):
			m.serveCover(w, r, strings.TrimPrefix(r.URL.Path, "/local/cover/"))
		case strings.HasPrefix(r.URL.Path, "/local/audio/"):
			m.serveAudio(w, r, strings.TrimPrefix(r.URL.Path, "/local/audio/"))
		case r.URL.Path == "/local/avatar":
			m.serveQueryAsset(w, r, `SELECT avatar_path FROM profile WHERE id = 1`, m.avatar, "no-cache")
		case r.URL.Path == "/local/brand-icon":
			m.serveQueryAsset(w, r, `SELECT value FROM settings WHERE key = 'ui_brand_icon_path'`, m.avatar, "no-cache")
		default:
			http.NotFound(w, r)
		}
	})
}

func (m *MediaHandler) serveBook(w http.ResponseWriter, r *http.Request, id string) {
	if !isSafeID(id) {
		http.Error(w, "invalid id", http.StatusBadRequest)
		return
	}

	var filePath, mimeType string
	err := m.db.QueryRow(`SELECT file_path, mime_type FROM items WHERE id = ?`, id).Scan(&filePath, &mimeType)
	if errors.Is(err, sql.ErrNoRows) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		http.Error(w, "database error", http.StatusInternalServerError)
		return
	}

	f, err := os.Open(filePath)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}

	if mimeType != "" {
		w.Header().Set("Content-Type", mimeType)
	}
	w.Header().Set("Cache-Control", "no-store")
	var reader io.ReadSeeker = f
	// Hide 1-frame embedded cover-art "vide" tracks on the fly so WebKitGTK/GStreamer
	// doesn't deadlock seeking on LibriVox/legacy .m4b audiobooks (zero remux, zero disk writes).
	if mimeType == "audio/mp4" {
		if patches := findStaticVideoTrackOffsets(f, info.Size()); len(patches) > 0 {
			reader = &patchedReadSeeker{File: f, patches: patches}
		}
	}

	http.ServeContent(w, r, filepath.Base(filePath), info.ModTime(), reader)
}

func (m *MediaHandler) serveComic(w http.ResponseWriter, r *http.Request, rest string) {
	// Routes:
	//   GET /local/comic/{id}/pages
	//   GET /local/comic/{id}/page/{url-encoded-name}
	id, sub, ok := strings.Cut(rest, "/")
	if !ok || !isSafeID(id) {
		http.Error(w, "invalid comic route", http.StatusBadRequest)
		return
	}

	var filePath, format string
	err := m.db.QueryRow(`SELECT file_path, format FROM items WHERE id = ?`, id).Scan(&filePath, &format)
	if errors.Is(err, sql.ErrNoRows) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		http.Error(w, "database error", http.StatusInternalServerError)
		return
	}
	if format != "cbr" {
		http.Error(w, "unsupported comic archive format", http.StatusBadRequest)
		return
	}

	if sub == "pages" {
		pages, err := metadata.ListCBRPages(filePath)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(pages)
		return
	}

	if encodedName, isPage := strings.CutPrefix(sub, "page/"); isPage && encodedName != "" {
		pageName, err := url.PathUnescape(encodedName)
		if err != nil {
			http.Error(w, "invalid page name", http.StatusBadRequest)
			return
		}
		data, mimeType, err := metadata.ReadCBRPage(filePath, pageName)
		if errors.Is(err, os.ErrNotExist) {
			http.NotFound(w, r)
			return
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", mimeType)
		w.Header().Set("Cache-Control", "public, max-age=86400")
		_, _ = w.Write(data)
		return
	}

	http.NotFound(w, r)
}

func (m *MediaHandler) serveCover(w http.ResponseWriter, r *http.Request, id string) {
	if !isSafeID(id) {
		http.Error(w, "invalid id", http.StatusBadRequest)
		return
	}

	var coverPath string
	err := m.db.QueryRow(`SELECT cover_path FROM items WHERE id = ?`, id).Scan(&coverPath)
	if errors.Is(err, sql.ErrNoRows) || coverPath == "" {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		http.Error(w, "database error", http.StatusInternalServerError)
		return
	}

	serveConfinedFile(w, r, coverPath, m.covers, "public, max-age=86400")
}

func (m *MediaHandler) serveQueryAsset(w http.ResponseWriter, r *http.Request, query, allowedDir, cacheControl string) {
	var filePath string
	err := m.db.QueryRow(query).Scan(&filePath)
	if errors.Is(err, sql.ErrNoRows) || filePath == "" {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		http.Error(w, "database error", http.StatusInternalServerError)
		return
	}
	serveConfinedFile(w, r, filePath, allowedDir, cacheControl)
}

func serveConfinedFile(w http.ResponseWriter, r *http.Request, filePath, allowedDir, cacheControl string) {
	if !isWithinDir(filePath, allowedDir) {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	w.Header().Set("Cache-Control", cacheControl)
	http.ServeFile(w, r, filePath)
}

func (m *MediaHandler) serveAudio(w http.ResponseWriter, r *http.Request, rest string) {
	// Route: GET /local/audio/{id}/chapters
	id, sub, ok := strings.Cut(rest, "/")
	if !ok || !isSafeID(id) || sub != "chapters" {
		http.Error(w, "invalid audio route", http.StatusBadRequest)
		return
	}

	var filePath, format string
	err := m.db.QueryRow(`SELECT file_path, format FROM items WHERE id = ?`, id).Scan(&filePath, &format)
	if errors.Is(err, sql.ErrNoRows) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		http.Error(w, "database error", http.StatusInternalServerError)
		return
	}
	switch strings.ToLower(format) {
	case "mp3", "m4a", "m4b":
	default:
		http.Error(w, "unsupported audio format", http.StatusBadRequest)
		return
	}

	chapters, err := metadata.ListAudioChapters(filePath)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(chapters)
}
func isSafeID(id string) bool {
	if id == "" || len(id) > 64 {
		return false
	}
	for _, r := range id {
		if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_') {
			return false
		}
	}
	return true
}

func isWithinDir(target, dir string) bool {
	absTarget, err := filepath.Abs(target)
	if err != nil {
		return false
	}
	absDir, err := filepath.Abs(dir)
	if err != nil {
		return false
	}
	rel, err := filepath.Rel(absDir, absTarget)
	if err != nil {
		return false
	}
	// Reject both parent traversal ("..") and the directory root itself (".").
	return rel != "." && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}
