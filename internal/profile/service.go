package profile

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"libraryos/internal/db"
	"libraryos/internal/paths"
)

// MaxReviewLength is the maximum number of characters allowed in a short review.
const MaxReviewLength = 2000

// DialogHooks provides optional native OS dialogs for avatar and backup files.
type DialogHooks struct {
	PickImage      func() (string, error)
	PickSaveBackup func() (string, error)
	PickOpenBackup func() (string, error)
}

// Service manages the single local user profile, ratings, reviews, stats, and JSON backups.
type Service struct {
	db      *sql.DB
	paths   paths.AppPaths
	dialogs DialogHooks
}

// NewService constructs a Profile Service.
func NewService(conn *sql.DB, p paths.AppPaths, dialogs DialogHooks) *Service {
	return &Service{
		db:      conn,
		paths:   p,
		dialogs: dialogs,
	}
}

// GetProfile returns the single local user profile.
func (s *Service) GetProfile() (db.Profile, error) {
	var p db.Profile
	err := s.db.QueryRow(`
		SELECT id, display_name, bio, avatar_path, created_at, updated_at
		FROM profile WHERE id = 1
	`).Scan(&p.ID, &p.DisplayName, &p.Bio, &p.AvatarPath, &p.CreatedAt, &p.UpdatedAt)
	if err != nil {
		return db.Profile{}, err
	}
	p.PopulateURLs()
	return p, nil
}

// UpdateProfile updates the user's display name and bio.
func (s *Service) UpdateProfile(displayName, bio string) (db.Profile, error) {
	name := strings.TrimSpace(displayName)
	if name == "" {
		return db.Profile{}, errors.New("display name cannot be empty")
	}
	if utf8.RuneCountInString(name) > 60 {
		return db.Profile{}, errors.New("display name must be 60 characters or fewer")
	}
	bio = strings.TrimSpace(bio)
	if utf8.RuneCountInString(bio) > 400 {
		return db.Profile{}, errors.New("bio must be 400 characters or fewer")
	}
	_, err := s.db.Exec(`
		UPDATE profile SET display_name = ?, bio = ?, updated_at = ? WHERE id = 1
	`, name, bio, time.Now().UTC())
	if err != nil {
		return db.Profile{}, err
	}
	return s.GetProfile()
}

// PickAndSetAvatar prompts for an avatar image and stores a copy locally.
func (s *Service) PickAndSetAvatar() (db.Profile, error) {
	if s.dialogs.PickImage == nil {
		return db.Profile{}, errors.New("image picker unavailable")
	}
	src, err := s.dialogs.PickImage()
	if err != nil {
		return db.Profile{}, err
	}
	if strings.TrimSpace(src) == "" {
		return s.GetProfile()
	}
	raw, err := os.ReadFile(src)
	if err != nil {
		return db.Profile{}, err
	}
	ext := strings.ToLower(filepath.Ext(src))
	switch ext {
	case ".jpg", ".jpeg", ".png", ".webp", ".gif":
	default:
		ext = ".png"
	}
	if err := os.MkdirAll(s.paths.Avatar, 0o755); err != nil {
		return db.Profile{}, err
	}
	target := filepath.Join(s.paths.Avatar, "profile"+ext)
	if err := os.WriteFile(target, raw, 0o644); err != nil {
		return db.Profile{}, err
	}
	_, err = s.db.Exec(`UPDATE profile SET avatar_path = ?, updated_at = ? WHERE id = 1`, target, time.Now().UTC())
	if err != nil {
		return db.Profile{}, err
	}
	return s.GetProfile()
}

// ClearAvatar removes the custom avatar image.
func (s *Service) ClearAvatar() (db.Profile, error) {
	var old string
	_ = s.db.QueryRow(`SELECT avatar_path FROM profile WHERE id = 1`).Scan(&old)
	if old != "" {
		_ = os.Remove(old)
	}
	_, err := s.db.Exec(`UPDATE profile SET avatar_path = '', updated_at = ? WHERE id = 1`, time.Now().UTC())
	if err != nil {
		return db.Profile{}, err
	}
	return s.GetProfile()
}

// ReviewInput updates an item's rating, short review, and reading status.
type ReviewInput struct {
	ItemID     string   `json:"itemId"`
	Rating     *float64 `json:"rating"`
	ReviewText string   `json:"reviewText"`
	Status     string   `json:"status"`
}

// SaveReview validates and saves a rating (0.5–5.0 half-stars), short review (≤2000 chars), and status.
func (s *Service) SaveReview(in ReviewInput) error {
	status := strings.ToLower(strings.TrimSpace(in.Status))
	if status != "" && !db.ValidStatuses[status] {
		return fmt.Errorf("invalid status: %s", in.Status)
	}

	var ratingArg any
	if in.Rating != nil {
		r := *in.Rating
		if r < 0.5 || r > 5.0 || math.Abs(r*2-math.Round(r*2)) > 1e-6 {
			return errors.New("rating must be between 0.5 and 5.0 in 0.5 increments")
		}
		ratingArg = math.Round(r*2) / 2
	}

	review := strings.TrimSpace(in.ReviewText)
	if utf8.RuneCountInString(review) > MaxReviewLength {
		return fmt.Errorf("review must be %d characters or fewer", MaxReviewLength)
	}

	now := time.Now().UTC()
	var reviewUpdated any
	if review != "" || in.Rating != nil {
		reviewUpdated = now
	}

	if status == "" {
		_, err := s.db.Exec(`
			UPDATE items SET rating = ?, review_text = ?, review_updated = ?, updated_at = ?
			WHERE id = ?
		`, ratingArg, review, reviewUpdated, now, in.ItemID)
		return err
	}

	// Keep progress_pct consistent when explicitly marking finished.
	if status == db.StatusFinished {
		_, err := s.db.Exec(`
			UPDATE items SET rating = ?, review_text = ?, review_updated = ?, status = ?, progress_pct = 100, updated_at = ?
			WHERE id = ?
		`, ratingArg, review, reviewUpdated, status, now, in.ItemID)
		return err
	}

	_, err := s.db.Exec(`
		UPDATE items SET rating = ?, review_text = ?, review_updated = ?, status = ?, updated_at = ?
		WHERE id = ?
	`, ratingArg, review, reviewUpdated, status, now, in.ItemID)
	return err
}

// GetStats computes reading and review statistics for the profile page.
func (s *Service) GetStats() (db.ReadingStats, error) {
	stats := db.ReadingStats{
		ByFormat: map[string]int{},
	}

	err := s.db.QueryRow(`
		SELECT
			COUNT(*),
			COALESCE(SUM(CASE WHEN status = 'reading' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN status = 'finished' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN rating IS NOT NULL THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN review_text != '' THEN 1 ELSE 0 END), 0),
			COALESCE(AVG(rating), 0),
			COALESCE(SUM(file_size), 0)
		FROM items
	`).Scan(
		&stats.TotalItems,
		&stats.ReadingCount,
		&stats.FinishedCount,
		&stats.RatedCount,
		&stats.ReviewedCount,
		&stats.AverageRating,
		&stats.TotalBytes,
	)
	if err != nil {
		return stats, err
	}
	stats.AverageRating = math.Round(stats.AverageRating*100) / 100

	rows, err := s.db.Query(`SELECT format, COUNT(*) FROM items GROUP BY format`)
	if err != nil {
		return stats, err
	}
	defer rows.Close()
	for rows.Next() {
		var format string
		var count int
		if err := rows.Scan(&format, &count); err != nil {
			return stats, err
		}
		stats.ByFormat[format] = count
	}
	return stats, rows.Err()
}

// ExportBackupWithDialog prompts for a save path and writes a portable JSON backup.
func (s *Service) ExportBackupWithDialog() (string, error) {
	if s.dialogs.PickSaveBackup == nil {
		return "", errors.New("save dialog unavailable")
	}
	target, err := s.dialogs.PickSaveBackup()
	if err != nil {
		return "", err
	}
	if strings.TrimSpace(target) == "" {
		return "", nil
	}
	if !strings.HasSuffix(strings.ToLower(target), ".json") {
		target += ".json"
	}
	if err := s.ExportBackupJSON(target); err != nil {
		return "", err
	}
	return target, nil
}

// ExportBackupJSON writes profile, settings, collections, and item annotations to JSON.
func (s *Service) ExportBackupJSON(targetPath string) error {
	prof, err := s.GetProfile()
	if err != nil {
		return err
	}

	settings := map[string]string{}
	sRows, err := s.db.Query(`SELECT key, value FROM settings`)
	if err == nil {
		for sRows.Next() {
			var k, v string
			if err := sRows.Scan(&k, &v); err == nil {
				settings[k] = v
			}
		}
		_ = sRows.Close()
	}

	collections := []db.Collection{}
	cRows, err := s.db.Query(`SELECT id, name, description, sort_order, created_at FROM collections`)
	if err == nil {
		for cRows.Next() {
			var c db.Collection
			if err := cRows.Scan(&c.ID, &c.Name, &c.Description, &c.SortOrder, &c.CreatedAt); err == nil {
				collections = append(collections, c)
			}
		}
		_ = cRows.Close()
	}

	colNames := map[string]string{}
	for _, c := range collections {
		colNames[c.ID] = c.Name
	}

	itemCols := map[string][]string{}
	icRows, err := s.db.Query(`SELECT item_id, collection_id FROM collection_items`)
	if err == nil {
		for icRows.Next() {
			var iid, cid string
			if err := icRows.Scan(&iid, &cid); err == nil {
				if name, ok := colNames[cid]; ok {
					itemCols[iid] = append(itemCols[iid], name)
				}
			}
		}
		_ = icRows.Close()
	}

	records := []db.BackupItemRecord{}
	iRows, err := s.db.Query(`
		SELECT id, file_hash, file_path, title, author, description, tags_json,
		       status, progress_pct, progress_loc, rating, review_text, review_updated, last_opened_at
		FROM items
	`)
	if err != nil {
		return err
	}
	defer iRows.Close()

	for iRows.Next() {
		var (
			id, tagsJSON string
			rec          db.BackupItemRecord
			rating       sql.NullFloat64
			reviewUpd    sql.NullTime
			lastOpened   sql.NullTime
		)
		if err := iRows.Scan(
			&id, &rec.FileHash, &rec.FilePath, &rec.Title, &rec.Author, &rec.Description, &tagsJSON,
			&rec.Status, &rec.ProgressPct, &rec.ProgressLoc, &rating, &rec.ReviewText, &reviewUpd, &lastOpened,
		); err != nil {
			return err
		}
		if rating.Valid {
			v := rating.Float64
			rec.Rating = &v
		}
		if reviewUpd.Valid {
			t := reviewUpd.Time
			rec.ReviewUpdated = &t
		}
		if lastOpened.Valid {
			t := lastOpened.Time
			rec.LastOpenedAt = &t
		}
		_ = json.Unmarshal([]byte(tagsJSON), &rec.Tags)
		if rec.Tags == nil {
			rec.Tags = []string{}
		}
		rec.Collections = itemCols[id]
		if rec.Collections == nil {
			rec.Collections = []string{}
		}
		records = append(records, rec)
	}

	payload := db.BackupPayload{
		Version:     1,
		ExportedAt:  time.Now().UTC(),
		Profile:     prof,
		Settings:    settings,
		Collections: collections,
		Items:       records,
	}

	raw, err := json.MarshalIndent(payload, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(targetPath, raw, 0o644)
}

// ImportBackupWithDialog prompts for a JSON backup file and restores annotations.
func (s *Service) ImportBackupWithDialog() (int, error) {
	if s.dialogs.PickOpenBackup == nil {
		return 0, errors.New("open dialog unavailable")
	}
	src, err := s.dialogs.PickOpenBackup()
	if err != nil {
		return 0, err
	}
	if strings.TrimSpace(src) == "" {
		return 0, nil
	}
	return s.ImportBackupJSON(src)
}

// ImportBackupJSON restores profile, settings, collections, and matching item reviews/progress.
// Returns the number of matched library items updated.
func (s *Service) ImportBackupJSON(sourcePath string) (int, error) {
	raw, err := os.ReadFile(sourcePath)
	if err != nil {
		return 0, err
	}
	var payload db.BackupPayload
	if err := json.Unmarshal(raw, &payload); err != nil {
		return 0, fmt.Errorf("invalid backup json: %w", err)
	}

	tx, err := s.db.Begin()
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()

	if strings.TrimSpace(payload.Profile.DisplayName) != "" {
		_, _ = tx.Exec(`UPDATE profile SET display_name = ?, bio = ?, updated_at = ? WHERE id = 1`,
			strings.TrimSpace(payload.Profile.DisplayName), strings.TrimSpace(payload.Profile.Bio), time.Now().UTC())
	}

	for k, v := range payload.Settings {
		_, _ = tx.Exec(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, k, v)
	}

	colIDByName := map[string]string{}
	for _, c := range payload.Collections {
		name := strings.TrimSpace(c.Name)
		if name == "" {
			continue
		}
		var cid string
		err := tx.QueryRow(`SELECT id FROM collections WHERE name = ?`, name).Scan(&cid)
		if errors.Is(err, sql.ErrNoRows) {
			cid = uuid.NewString()
			_, err = tx.Exec(`INSERT INTO collections (id, name, description, sort_order) VALUES (?, ?, ?, ?)`,
				cid, name, c.Description, c.SortOrder)
			if err != nil {
				return 0, err
			}
		}
		colIDByName[name] = cid
	}

	matched := 0
	for _, rec := range payload.Items {
		var itemID string
		err := tx.QueryRow(`
			SELECT id FROM items
			WHERE (file_hash != '' AND file_hash = ?) OR file_path = ?
			LIMIT 1
		`, rec.FileHash, rec.FilePath).Scan(&itemID)
		if err != nil {
			continue
		}

		status := rec.Status
		if !db.ValidStatuses[status] {
			status = db.StatusUnstarted
		}
		tagsJSON, _ := json.Marshal(rec.Tags)
		if rec.Tags == nil {
			tagsJSON = []byte("[]")
		}
		var ratingArg any
		if rec.Rating != nil && *rec.Rating >= 0.5 && *rec.Rating <= 5.0 {
			ratingArg = math.Round(*rec.Rating*2) / 2
		}

		_, err = tx.Exec(`
			UPDATE items SET
				title = COALESCE(NULLIF(?, ''), title),
				author = COALESCE(NULLIF(?, ''), author),
				description = COALESCE(NULLIF(?, ''), description),
				tags_json = ?,
				status = ?,
				progress_pct = ?,
				progress_loc = ?,
				rating = ?,
				review_text = ?,
				review_updated = ?,
				last_opened_at = ?,
				updated_at = ?
			WHERE id = ?
		`, rec.Title, rec.Author, rec.Description, string(tagsJSON), status,
			rec.ProgressPct, rec.ProgressLoc, ratingArg, rec.ReviewText, rec.ReviewUpdated,
			rec.LastOpenedAt, time.Now().UTC(), itemID)
		if err != nil {
			return 0, err
		}

		for _, cname := range rec.Collections {
			if cid, ok := colIDByName[cname]; ok {
				_, _ = tx.Exec(`INSERT OR IGNORE INTO collection_items (collection_id, item_id) VALUES (?, ?)`, cid, itemID)
			}
		}
		matched++
	}

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return matched, nil
}
