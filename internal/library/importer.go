// Package library implements hybrid book importing, folder scanning, search, and collections.
package library

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/google/uuid"

	"libraryos/internal/db"
	"libraryos/internal/metadata"
)

var unsafeFilenameRe = regexp.MustCompile(`[^a-zA-Z0-9._-]+`)

// ImportFile imports a single file into SQLite using either reference or managed storage.
// Returns (itemID, skipped, err).
func ImportFile(conn *sql.DB, booksDir, coversDir, srcPath string, copyToManaged bool) (string, bool, error) {
	absSrc, err := filepath.Abs(srcPath)
	if err != nil {
		return "", false, fmt.Errorf("resolve path %s: %w", srcPath, err)
	}
	info, err := os.Stat(absSrc)
	if err != nil {
		return "", false, fmt.Errorf("stat %s: %w", absSrc, err)
	}
	if info.IsDir() {
		return "", true, nil
	}

	hash, size, err := metadata.PartialSHA256(absSrc)
	if err != nil {
		return "", false, fmt.Errorf("hash %s: %w", absSrc, err)
	}

	// Deduplicate by exact file_path or matching hash (if already indexed).
	var existingID string
	err = conn.QueryRow(`SELECT id FROM items WHERE file_path = ? OR (file_hash != '' AND file_hash = ?) LIMIT 1`, absSrc, hash).Scan(&existingID)
	if err == nil {
		// Clear missing flag if file returned.
		_, _ = conn.Exec(`UPDATE items SET missing = 0, file_size = ? WHERE id = ?`, size, existingID)
		return existingID, true, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return "", false, err
	}

	id := uuid.NewString()
	targetPath := absSrc
	storageMode := db.StorageReference

	if copyToManaged {
		copied, err := copyIntoManaged(absSrc, booksDir, id)
		if err != nil {
			return "", false, fmt.Errorf("copy into managed library: %w", err)
		}
		targetPath = copied
		storageMode = db.StorageManaged
	}

	meta := metadata.Extract(targetPath)
	coverPath := ""
	if len(meta.CoverBytes) > 0 {
		if cp, err := metadata.SaveCover(coversDir, id, meta.CoverBytes, meta.CoverExt); err == nil {
			coverPath = cp
		}
	}

	tagsJSON, err := json.Marshal(meta.Tags)
	if err != nil || meta.Tags == nil {
		tagsJSON = []byte("[]")
	}

	_, err = conn.Exec(`
		INSERT INTO items (
			id, title, sort_title, author, description, language, publisher, published_date,
			format, mime_type, file_path, storage_mode, file_size, file_hash, cover_path,
			page_count, tags_json, metadata_json, missing, status
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', 0, ?)
	`,
		id, meta.Title, metadata.SortTitle(meta.Title), meta.Author, meta.Description,
		meta.Language, meta.Publisher, meta.PublishedDate, meta.Format, meta.MimeType,
		targetPath, storageMode, size, hash, coverPath, meta.PageCount, string(tagsJSON),
		db.StatusUnstarted,
	)
	if err != nil {
		if storageMode == db.StorageManaged {
			_ = os.Remove(targetPath)
		}
		if coverPath != "" {
			_ = os.Remove(coverPath)
		}
		return "", false, fmt.Errorf("insert item: %w", err)
	}

	return id, false, nil
}

func copyIntoManaged(srcPath, booksDir, id string) (string, error) {
	if err := os.MkdirAll(booksDir, 0o755); err != nil {
		return "", err
	}
	base := filepath.Base(srcPath)
	safe := unsafeFilenameRe.ReplaceAllString(base, "_")
	safe = strings.Trim(safe, "_")
	if safe == "" {
		safe = "book" + filepath.Ext(srcPath)
	}
	dstPath := filepath.Join(booksDir, id[:8]+"-"+safe)

	in, err := os.Open(srcPath)
	if err != nil {
		return "", err
	}
	defer in.Close()

	out, err := os.OpenFile(dstPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
	if err != nil {
		return "", err
	}

	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		_ = os.Remove(dstPath)
		return "", err
	}
	if err := out.Close(); err != nil {
		_ = os.Remove(dstPath)
		return "", err
	}
	return dstPath, nil
}
