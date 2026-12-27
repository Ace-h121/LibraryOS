package settings

import (
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// DialogHooks allows main.go to inject native OS pickers while keeping
// settings unit tests completely headless.
type DialogHooks struct {
	PickImage func() (string, error)
}

// Service manages key-value application settings and custom branding assets in SQLite.
type Service struct {
	db        *sql.DB
	assetsDir string
	dialogs   DialogHooks
}

// NewService constructs a Settings Service.
// assetsDir is where uploaded local UI assets (such as the custom top-left brand icon)
// are safely copied so they stay available offline even if the original file moves.
func NewService(conn *sql.DB, assetsDir string, dialogs DialogHooks) *Service {
	return &Service{
		db:        conn,
		assetsDir: assetsDir,
		dialogs:   dialogs,
	}
}

// GetAll returns all stored settings as a map.
func (s *Service) GetAll() (map[string]string, error) {
	rows, err := s.db.Query(`SELECT key, value FROM settings`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := map[string]string{}
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err != nil {
			return nil, err
		}
		out[k] = v
	}
	return out, rows.Err()
}

// Get returns a single setting value (or empty string if unset).
func (s *Service) Get(key string) (string, error) {
	var val string
	err := s.db.QueryRow(`SELECT value FROM settings WHERE key = ?`, key).Scan(&val)
	if err == sql.ErrNoRows {
		return "", nil
	}
	return val, err
}

// Set persists a single setting key-value pair.
func (s *Service) Set(key, value string) error {
	_, err := s.db.Exec(`
		INSERT INTO settings (key, value) VALUES (?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value
	`, key, value)
	return err
}

// SetMany persists multiple setting key-value pairs in a single transaction.
func (s *Service) SetMany(values map[string]string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	for k, v := range values {
		if _, err := tx.Exec(`
			INSERT INTO settings (key, value) VALUES (?, ?)
			ON CONFLICT(key) DO UPDATE SET value = excluded.value
		`, k, v); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// PickAndSetBrandIcon opens the OS image picker, copies the selected image into
// LibraryOS's local data directory, and returns the updated settings map.
func (s *Service) PickAndSetBrandIcon() (map[string]string, error) {
	if s.dialogs.PickImage == nil {
		return nil, errors.New("image picker unavailable")
	}
	src, err := s.dialogs.PickImage()
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(src) == "" {
		return s.GetAll()
	}
	return s.SetBrandIconFromPath(src)
}

// SetBrandIconFromPath copies a local image file to become the top-left brand icon
// and persists the metadata keys in SQLite. Exported separately for headless testing.
func (s *Service) SetBrandIconFromPath(src string) (map[string]string, error) {
	if strings.TrimSpace(s.assetsDir) == "" {
		return nil, errors.New("assets directory not configured")
	}
	raw, err := os.ReadFile(src)
	if err != nil {
		return nil, fmt.Errorf("read brand icon: %w", err)
	}
	ext := strings.ToLower(filepath.Ext(src))
	switch ext {
	case ".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg":
	default:
		ext = ".png"
	}

	if err := os.MkdirAll(s.assetsDir, 0o755); err != nil {
		return nil, err
	}

	// Remove any previous brand icon with a different extension so stale files don't pile up.
	if oldPath, _ := s.Get("ui_brand_icon_path"); oldPath != "" && oldPath != filepath.Join(s.assetsDir, "brand-icon"+ext) {
		_ = os.Remove(oldPath)
	}

	target := filepath.Join(s.assetsDir, "brand-icon"+ext)
	if err := os.WriteFile(target, raw, 0o644); err != nil {
		return nil, fmt.Errorf("save brand icon: %w", err)
	}

	version := fmt.Sprintf("%d", time.Now().UnixNano())
	if err := s.SetMany(map[string]string{
		"ui_brand_icon_kind":    "custom",
		"ui_brand_icon_path":    target,
		"ui_brand_icon_updated": version,
	}); err != nil {
		return nil, err
	}
	return s.GetAll()
}

// ClearBrandIcon deletes the custom top-left image file and reverts to the built-in icon.
func (s *Service) ClearBrandIcon(fallbackKind string) (map[string]string, error) {
	if oldPath, _ := s.Get("ui_brand_icon_path"); oldPath != "" {
		_ = os.Remove(oldPath)
	}
	if strings.TrimSpace(fallbackKind) == "" || fallbackKind == "custom" {
		fallbackKind = "book"
	}
	if err := s.SetMany(map[string]string{
		"ui_brand_icon_kind":    fallbackKind,
		"ui_brand_icon_path":    "",
		"ui_brand_icon_updated": "",
	}); err != nil {
		return nil, err
	}
	return s.GetAll()
}
