package library

import (
	"database/sql"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"

	"libraryos/internal/db"
	"libraryos/internal/metadata"
)

// ScanFolder recursively walks folderPath for supported book extensions and imports them in-place.
func ScanFolder(conn *sql.DB, booksDir, coversDir, folderPath string) (db.ImportResult, error) {
	res := db.ImportResult{
		Errors:  []string{},
		ItemIDs: []string{},
	}

	absFolder, err := filepath.Abs(folderPath)
	if err != nil {
		return res, err
	}

	err = filepath.WalkDir(absFolder, func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			res.Errors = append(res.Errors, walkErr.Error())
			return nil
		}
		if d.IsDir() {
			name := d.Name()
			if name != "." && strings.HasPrefix(name, ".") {
				return filepath.SkipDir
			}
			return nil
		}
		if strings.HasPrefix(d.Name(), ".") {
			return nil
		}
		format, _ := metadata.DetectFormat(path)
		if format == "other" {
			return nil
		}

		id, skipped, impErr := ImportFile(conn, booksDir, coversDir, path, false)
		if impErr != nil {
			res.Errors = append(res.Errors, path+": "+impErr.Error())
			return nil
		}
		if skipped {
			res.Skipped++
		} else {
			res.Added++
			res.ItemIDs = append(res.ItemIDs, id)
		}
		return nil
	})
	if err != nil {
		return res, err
	}

	return res, nil
}

// ReconcileMissing checks all indexed items and updates their missing flag based on disk presence.
func ReconcileMissing(conn *sql.DB) (int, error) {
	rows, err := conn.Query(`SELECT id, file_path, missing FROM items`)
	if err != nil {
		return 0, err
	}
	type entry struct {
		id      string
		path    string
		missing int
	}
	var list []entry
	for rows.Next() {
		var e entry
		if err := rows.Scan(&e.id, &e.path, &e.missing); err != nil {
			_ = rows.Close()
			return 0, err
		}
		list = append(list, e)
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return 0, err
	}
	_ = rows.Close()

	missingCount := 0
	now := time.Now().UTC()
	for _, e := range list {
		_, statErr := os.Stat(e.path)
		nowMissing := 0
		if statErr != nil {
			nowMissing = 1
			missingCount++
		}
		if nowMissing != e.missing {
			if _, err := conn.Exec(`UPDATE items SET missing = ?, updated_at = ? WHERE id = ?`, nowMissing, now, e.id); err != nil {
				return missingCount, err
			}
		}
	}
	return missingCount, nil
}
