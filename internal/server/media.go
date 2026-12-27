package server

import (
	"database/sql"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

// MediaHandler serves /local/book/{id}, /local/cover/{id}, and /local/avatar.
// It resolves IDs strictly through SQLite and never accepts raw filesystem paths.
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
		switch {
		case strings.HasPrefix(r.URL.Path, "/local/book/"):
			id := strings.TrimPrefix(r.URL.Path, "/local/book/")
			m.serveBook(w, r, id)
		case strings.HasPrefix(r.URL.Path, "/local/cover/"):
			id := strings.TrimPrefix(r.URL.Path, "/local/cover/")
			m.serveCover(w, r, id)
		case r.URL.Path == "/local/avatar":
			m.serveAvatar(w, r)
		case r.URL.Path == "/local/brand-icon":
			m.serveBrandIcon(w, r)
		default:
			next.ServeHTTP(w, r)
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
	http.ServeContent(w, r, filepath.Base(filePath), info.ModTime(), f)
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

	if !isWithinDir(coverPath, m.covers) {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}

	w.Header().Set("Cache-Control", "public, max-age=86400")
	http.ServeFile(w, r, coverPath)
}

func (m *MediaHandler) serveAvatar(w http.ResponseWriter, r *http.Request) {
	var avatarPath string
	err := m.db.QueryRow(`SELECT avatar_path FROM profile WHERE id = 1`).Scan(&avatarPath)
	if err != nil || avatarPath == "" {
		http.NotFound(w, r)
		return
	}

	if !isWithinDir(avatarPath, m.avatar) {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}

	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFile(w, r, avatarPath)
}

func (m *MediaHandler) serveBrandIcon(w http.ResponseWriter, r *http.Request) {
	var iconPath string
	err := m.db.QueryRow(`SELECT value FROM settings WHERE key = 'ui_brand_icon_path'`).Scan(&iconPath)
	if err != nil || iconPath == "" {
		http.NotFound(w, r)
		return
	}

	// Confine serving strictly to the managed avatar/branding directory.
	if !isWithinDir(iconPath, m.avatar) {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}

	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFile(w, r, iconPath)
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
	return rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}
