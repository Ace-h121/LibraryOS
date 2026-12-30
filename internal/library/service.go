package library

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/google/uuid"

	"libraryos/internal/db"
	"libraryos/internal/launcher"
	"libraryos/internal/metadata"
	"libraryos/internal/paths"
)

// DialogHooks allows wiring native OS file pickers from Wails v3 without coupling unit tests to a GUI.
type DialogHooks struct {
	PickFiles  func() ([]string, error)
	PickFolder func() (string, error)
	PickImage  func() (string, error)
}

// Service manages books, metadata, collections, watched folders, and external launching.
type Service struct {
	db           *sql.DB
	paths        paths.AppPaths
	dialogs      DialogHooks
	mediaBaseURL string
}

func (s *Service) SetMediaBaseURL(url string) {
	s.mediaBaseURL = url
}

func (s *Service) GetMediaBaseURL() string {
	return s.mediaBaseURL
}

// NewService constructs a Library Service.
func NewService(conn *sql.DB, p paths.AppPaths, dialogs DialogHooks) *Service {
	return &Service{
		db:      conn,
		paths:   p,
		dialogs: dialogs,
	}
}

const itemSelectColumns = `
	i.id, i.title, i.sort_title, i.author, i.description, i.language, i.publisher,
	i.published_date, i.format, i.mime_type, i.file_path, i.storage_mode, i.file_size,
	i.file_hash, i.cover_path, i.page_count, i.tags_json, i.metadata_json, i.missing,
	i.status, i.progress_pct, i.progress_loc, i.rating, i.review_text, i.review_updated,
	i.last_opened_at, i.added_at, i.updated_at`

// GetCapabilities returns backend-owned format lists and validation limits
// so the frontend reads a single source of truth via Wails bindings.
func (s *Service) GetCapabilities() db.AppCapabilities {
	statuses := make([]string, len(db.StatusOrder))
	copy(statuses, db.StatusOrder)
	return db.AppCapabilities{
		SupportedFormats: metadata.SupportedFormats(),
		BuiltinFormats:   metadata.BuiltinFormats(),
		Statuses:         statuses,
		MaxReviewLength:  db.MaxReviewLength,
	}
}

// ListItems queries items with optional search, filters, and sorting.
func (s *Service) ListItems(q db.ItemQuery) ([]db.Item, error) {
	var clauses []string
	var args []any

	if search := strings.TrimSpace(q.Search); search != "" {
		like := "%" + strings.ToLower(search) + "%"
		clauses = append(clauses, `(LOWER(i.title) LIKE ? OR LOWER(i.author) LIKE ? OR LOWER(i.description) LIKE ? OR LOWER(i.tags_json) LIKE ?)`)
		args = append(args, like, like, like, like)
	}
	if format := strings.TrimSpace(strings.ToLower(q.Format)); format != "" && format != "all" {
		clauses = append(clauses, `i.format = ?`)
		args = append(args, format)
	}
	if status := strings.TrimSpace(strings.ToLower(q.Status)); status != "" && status != "all" {
		clauses = append(clauses, `i.status = ?`)
		args = append(args, status)
	}
	if q.MinRating > 0 {
		clauses = append(clauses, `i.rating >= ?`)
		args = append(args, q.MinRating)
	}
	if colID := strings.TrimSpace(q.CollectionID); colID != "" {
		clauses = append(clauses, `EXISTS (SELECT 1 FROM collection_items ci WHERE ci.item_id = i.id AND ci.collection_id = ?)`)
		args = append(args, colID)
	}

	where := ""
	if len(clauses) > 0 {
		where = "WHERE " + strings.Join(clauses, " AND ")
	}

	orderCol := "i.added_at"
	defaultDir := "DESC"
	switch strings.ToLower(q.SortBy) {
	case "title":
		orderCol = "i.sort_title"
		defaultDir = "ASC"
	case "author":
		orderCol = "LOWER(i.author), i.sort_title"
		defaultDir = "ASC"
	case "opened":
		orderCol = "COALESCE(i.last_opened_at, '0001-01-01')"
		defaultDir = "DESC"
	case "rating":
		orderCol = "COALESCE(i.rating, -1)"
		defaultDir = "DESC"
	case "size":
		orderCol = "i.file_size"
		defaultDir = "DESC"
	case "added":
		orderCol = "i.added_at"
		defaultDir = "DESC"
	}

	dir := defaultDir
	if strings.EqualFold(q.SortDir, "asc") {
		dir = "ASC"
	} else if strings.EqualFold(q.SortDir, "desc") {
		dir = "DESC"
	}

	query := fmt.Sprintf(`
		SELECT %s
		FROM items i
		%s
		ORDER BY %s %s
	`, itemSelectColumns, where, orderCol, dir)

	if q.Limit > 0 {
		query += " LIMIT ?"
		args = append(args, q.Limit)
		if q.Offset > 0 {
			query += " OFFSET ?"
			args = append(args, q.Offset)
		}
	}

	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := []db.Item{}
	for rows.Next() {
		it, err := scanItem(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, it)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	// Attach collection IDs for each returned item.
	if len(items) > 0 {
		colMap, err := s.loadItemCollectionMap()
		if err == nil {
			for idx := range items {
				if ids, ok := colMap[items[idx].ID]; ok {
					items[idx].CollectionIDs = ids
				} else {
					items[idx].CollectionIDs = []string{}
				}
			}
		}
	}

	return items, nil
}

// GetItem returns a single item by ID.
func (s *Service) GetItem(id string) (db.Item, error) {
	row := s.db.QueryRow(fmt.Sprintf(`SELECT %s FROM items i WHERE i.id = ?`, itemSelectColumns), id)
	it, err := scanItem(row)
	if err != nil {
		return db.Item{}, err
	}
	it.CollectionIDs, _ = s.getItemCollections(id)
	if it.CollectionIDs == nil {
		it.CollectionIDs = []string{}
	}
	return it, nil
}

// PickAndImportFiles opens the native OS file picker and imports selected files.
func (s *Service) PickAndImportFiles(copyToManaged bool) (db.ImportResult, error) {
	if s.dialogs.PickFiles == nil {
		return db.ImportResult{}, errors.New("file picker unavailable")
	}
	selected, err := s.dialogs.PickFiles()
	if err != nil {
		return db.ImportResult{}, err
	}
	if len(selected) == 0 {
		return db.ImportResult{Errors: []string{}, ItemIDs: []string{}}, nil
	}
	return s.ImportFiles(selected, copyToManaged)
}

// ImportFiles imports explicit file paths using reference or managed storage.
// On Android, files picked via the Storage Access Framework live in a temporary
// cache directory that the OS can evict, so managed copy is always enforced.
func (s *Service) ImportFiles(filePaths []string, copyToManaged bool) (db.ImportResult, error) {
	if runtime.GOOS == "android" {
		copyToManaged = true
	}
	res := db.ImportResult{
		Errors:  []string{},
		ItemIDs: []string{},
	}
	for _, fp := range filePaths {
		id, skipped, err := ImportFile(s.db, s.paths.Books, s.paths.Covers, fp, copyToManaged)
		if err != nil {
			res.Errors = append(res.Errors, fp+": "+err.Error())
			continue
		}
		if skipped {
			res.Skipped++
		} else {
			res.Added++
			res.ItemIDs = append(res.ItemIDs, id)
		}
	}
	return res, nil
}

// PickAndAddWatchedFolder prompts for a folder, registers it as watched, and scans it.
func (s *Service) PickAndAddWatchedFolder() (db.ImportResult, error) {
	if runtime.GOOS == "android" {
		return db.ImportResult{}, errors.New("watched folders are not supported on Android; use Select Book Files instead")
	}
	if s.dialogs.PickFolder == nil {
		return db.ImportResult{}, errors.New("folder picker unavailable")
	}
	folder, err := s.dialogs.PickFolder()
	if err != nil {
		return db.ImportResult{}, err
	}
	if strings.TrimSpace(folder) == "" {
		return db.ImportResult{Errors: []string{}, ItemIDs: []string{}}, nil
	}
	return s.AddWatchedFolder(folder)
}

// AddWatchedFolder saves a watched folder and runs an initial scan on it.
func (s *Service) AddWatchedFolder(folderPath string) (db.ImportResult, error) {
	abs, err := filepath.Abs(folderPath)
	if err != nil {
		return db.ImportResult{}, err
	}
	label := filepath.Base(abs)
	_, err = s.db.Exec(`
		INSERT INTO watched_folders (path, label, enabled, last_scanned)
		VALUES (?, ?, 1, ?)
		ON CONFLICT(path) DO UPDATE SET enabled = 1
	`, abs, label, time.Now().UTC())
	if err != nil {
		return db.ImportResult{}, err
	}
	res, err := ScanFolder(s.db, s.paths.Books, s.paths.Covers, abs)
	if err != nil {
		return res, err
	}
	_, _ = s.db.Exec(`UPDATE watched_folders SET last_scanned = ? WHERE path = ?`, time.Now().UTC(), abs)
	return res, nil
}

// ListWatchedFolders returns all configured watched folders.
func (s *Service) ListWatchedFolders() ([]db.WatchedFolder, error) {
	rows, err := s.db.Query(`SELECT id, path, label, enabled, last_scanned FROM watched_folders ORDER BY path ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list := []db.WatchedFolder{}
	for rows.Next() {
		var wf db.WatchedFolder
		var enabled int
		if err := rows.Scan(&wf.ID, &wf.Path, &wf.Label, &enabled, &wf.LastScanned); err != nil {
			return nil, err
		}
		wf.Enabled = enabled != 0
		list = append(list, wf)
	}
	return list, rows.Err()
}

// RemoveWatchedFolder removes a watched folder (without deleting indexed items).
func (s *Service) RemoveWatchedFolder(id int64) error {
	_, err := s.db.Exec(`DELETE FROM watched_folders WHERE id = ?`, id)
	return err
}

// ScanAllWatchedFolders scans every enabled watched folder and reconciles missing items.
func (s *Service) ScanAllWatchedFolders() (db.ImportResult, error) {
	folders, err := s.ListWatchedFolders()
	if err != nil {
		return db.ImportResult{}, err
	}
	total := db.ImportResult{Errors: []string{}, ItemIDs: []string{}}
	for _, wf := range folders {
		if !wf.Enabled {
			continue
		}
		res, scanErr := ScanFolder(s.db, s.paths.Books, s.paths.Covers, wf.Path)
		if scanErr != nil {
			total.Errors = append(total.Errors, wf.Path+": "+scanErr.Error())
			continue
		}
		total.Added += res.Added
		total.Skipped += res.Skipped
		total.Errors = append(total.Errors, res.Errors...)
		total.ItemIDs = append(total.ItemIDs, res.ItemIDs...)
		_, _ = s.db.Exec(`UPDATE watched_folders SET last_scanned = ? WHERE id = ?`, time.Now().UTC(), wf.ID)
	}
	missing, _ := ReconcileMissing(s.db)
	total.Missing = missing
	return total, nil
}

// UpdateMetadataInput holds editable metadata fields.
type UpdateMetadataInput struct {
	ID            string   `json:"id"`
	Title         string   `json:"title"`
	Author        string   `json:"author"`
	Description   string   `json:"description"`
	Language      string   `json:"language"`
	Publisher     string   `json:"publisher"`
	PublishedDate string   `json:"publishedDate"`
	Tags          []string `json:"tags"`
}

// UpdateMetadata updates editable metadata fields on an item.
func (s *Service) UpdateMetadata(in UpdateMetadataInput) (db.Item, error) {
	title := strings.TrimSpace(in.Title)
	if title == "" {
		return db.Item{}, errors.New("title cannot be empty")
	}
	tags := in.Tags
	if tags == nil {
		tags = []string{}
	}
	tagsJSON, err := json.Marshal(tags)
	if err != nil {
		return db.Item{}, err
	}

	_, err = s.db.Exec(`
		UPDATE items SET
			title = ?, sort_title = ?, author = ?, description = ?,
			language = ?, publisher = ?, published_date = ?, tags_json = ?,
			updated_at = ?
		WHERE id = ?
	`, title, metadata.SortTitle(title), strings.TrimSpace(in.Author), strings.TrimSpace(in.Description),
		strings.TrimSpace(in.Language), strings.TrimSpace(in.Publisher), strings.TrimSpace(in.PublishedDate),
		string(tagsJSON), time.Now().UTC(), in.ID)
	if err != nil {
		return db.Item{}, err
	}
	return s.GetItem(in.ID)
}

// SaveCoverBase64 stores a cover image (e.g., generated by pdf.js or foliate-js) for an item.
func (s *Service) SaveCoverBase64(itemID, base64Data, ext string) (db.Item, error) {
	if idx := strings.Index(base64Data, ","); idx != -1 && strings.HasPrefix(base64Data[:idx], "data:") {
		base64Data = base64Data[idx+1:]
	}
	raw, err := base64.StdEncoding.DecodeString(base64Data)
	if err != nil {
		return db.Item{}, fmt.Errorf("decode cover: %w", err)
	}
	return s.saveItemCover(itemID, raw, ext)
}

// PickAndSetCover opens an image picker and assigns the selected image as the item's cover.
func (s *Service) PickAndSetCover(itemID string) (db.Item, error) {
	if s.dialogs.PickImage == nil {
		return db.Item{}, errors.New("image picker unavailable")
	}
	imgPath, err := s.dialogs.PickImage()
	if err != nil {
		return db.Item{}, err
	}
	if strings.TrimSpace(imgPath) == "" {
		return s.GetItem(itemID)
	}
	raw, err := os.ReadFile(imgPath)
	if err != nil {
		return db.Item{}, err
	}
	return s.saveItemCover(itemID, raw, filepath.Ext(imgPath))
}

func (s *Service) saveItemCover(itemID string, raw []byte, ext string) (db.Item, error) {
	var oldCover string
	if err := s.db.QueryRow(`SELECT cover_path FROM items WHERE id = ?`, itemID).Scan(&oldCover); err != nil {
		return db.Item{}, err
	}
	coverPath, err := metadata.SaveManagedImage(s.paths.Covers, itemID, raw, ext, oldCover)
	if err != nil {
		return db.Item{}, err
	}
	if _, err := s.db.Exec(`UPDATE items SET cover_path = ?, updated_at = ? WHERE id = ?`, coverPath, time.Now().UTC(), itemID); err != nil {
		return db.Item{}, err
	}
	return s.GetItem(itemID)
}

// DeleteItem removes an item from SQLite, and optionally deletes the managed file from disk.
func (s *Service) DeleteItem(id string, deleteManagedFile bool) error {
	var filePath, storageMode, coverPath string
	err := s.db.QueryRow(`SELECT file_path, storage_mode, cover_path FROM items WHERE id = ?`, id).Scan(&filePath, &storageMode, &coverPath)
	if err != nil {
		return err
	}
	if _, err := s.db.Exec(`DELETE FROM items WHERE id = ?`, id); err != nil {
		return err
	}
	if coverPath != "" {
		_ = os.Remove(coverPath)
	}
	if deleteManagedFile && storageMode == db.StorageManaged && filePath != "" {
		_ = os.Remove(filePath)
	}
	return nil
}

// MarkOpened updates last_opened_at and promotes unstarted items to reading.
func (s *Service) MarkOpened(id string) (db.Item, error) {
	now := time.Now().UTC()
	_, err := s.db.Exec(`
		UPDATE items SET
			last_opened_at = ?,
			status = CASE WHEN status = 'unstarted' THEN 'reading' ELSE status END,
			updated_at = ?
		WHERE id = ?
	`, now, now, id)
	if err != nil {
		return db.Item{}, err
	}
	return s.GetItem(id)
}

// OpenExternally launches an item using a configured per-format app or the OS default handler.
func (s *Service) OpenExternally(id string) error {
	it, err := s.GetItem(id)
	if err != nil {
		return err
	}
	var customApp string
	_ = s.db.QueryRow(`SELECT value FROM settings WHERE key = ?`, "external_app_"+it.Format).Scan(&customApp)
	if err := launcher.OpenExternal(it.FilePath, customApp); err != nil {
		return err
	}
	_, _ = s.MarkOpened(id)
	return nil
}

// SaveReaderProgress persists the current reading location and percent.
func (s *Service) SaveReaderProgress(id, location string, pct float64, pageCount int) error {
	if pct < 0 {
		pct = 0
	}
	if pct > 100 {
		pct = 100
	}
	now := time.Now().UTC()
	if pageCount > 0 {
		_, err := s.db.Exec(`
			UPDATE items SET progress_loc = ?, progress_pct = ?, page_count = ?, last_opened_at = ?, updated_at = ?
			WHERE id = ?
		`, location, pct, pageCount, now, now, id)
		return err
	}
	_, err := s.db.Exec(`
		UPDATE items SET progress_loc = ?, progress_pct = ?, last_opened_at = ?, updated_at = ?
		WHERE id = ?
	`, location, pct, now, now, id)
	return err
}

// ListCollections returns all custom collections with item counts.
func (s *Service) ListCollections() ([]db.Collection, error) {
	rows, err := s.db.Query(`
		SELECT c.id, c.name, c.description, c.sort_order, c.created_at,
		       COUNT(ci.item_id) AS item_count
		FROM collections c
		LEFT JOIN collection_items ci ON ci.collection_id = c.id
		GROUP BY c.id
		ORDER BY c.sort_order ASC, LOWER(c.name) ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list := []db.Collection{}
	for rows.Next() {
		var c db.Collection
		if err := rows.Scan(&c.ID, &c.Name, &c.Description, &c.SortOrder, &c.CreatedAt, &c.ItemCount); err != nil {
			return nil, err
		}
		list = append(list, c)
	}
	return list, rows.Err()
}

// CreateCollection creates a new shelf/collection.
func (s *Service) CreateCollection(name, description string) (db.Collection, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return db.Collection{}, errors.New("collection name cannot be empty")
	}
	id := uuid.NewString()
	now := time.Now().UTC()
	_, err := s.db.Exec(`
		INSERT INTO collections (id, name, description, created_at)
		VALUES (?, ?, ?, ?)
	`, id, name, strings.TrimSpace(description), now)
	if err != nil {
		return db.Collection{}, err
	}
	return db.Collection{
		ID:          id,
		Name:        name,
		Description: strings.TrimSpace(description),
		CreatedAt:   now,
	}, nil
}

// UpdateCollection renames or updates a collection description.
func (s *Service) UpdateCollection(id, name, description string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return errors.New("collection name cannot be empty")
	}
	_, err := s.db.Exec(`UPDATE collections SET name = ?, description = ? WHERE id = ?`, name, strings.TrimSpace(description), id)
	return err
}

// DeleteCollection removes a collection (items remain in library).
func (s *Service) DeleteCollection(id string) error {
	_, err := s.db.Exec(`DELETE FROM collections WHERE id = ?`, id)
	return err
}

// SetItemCollections replaces the collections assigned to an item.
func (s *Service) SetItemCollections(itemID string, collectionIDs []string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.Exec(`DELETE FROM collection_items WHERE item_id = ?`, itemID); err != nil {
		return err
	}
	for _, cid := range collectionIDs {
		if _, err := tx.Exec(`INSERT OR IGNORE INTO collection_items (collection_id, item_id) VALUES (?, ?)`, cid, itemID); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// ToggleItemCollection adds or removes an item from a collection.
func (s *Service) ToggleItemCollection(itemID, collectionID string) (bool, error) {
	var exists int
	err := s.db.QueryRow(`SELECT COUNT(*) FROM collection_items WHERE item_id = ? AND collection_id = ?`, itemID, collectionID).Scan(&exists)
	if err != nil {
		return false, err
	}
	if exists > 0 {
		_, err = s.db.Exec(`DELETE FROM collection_items WHERE item_id = ? AND collection_id = ?`, itemID, collectionID)
		return false, err
	}
	_, err = s.db.Exec(`INSERT INTO collection_items (collection_id, item_id) VALUES (?, ?)`, collectionID, itemID)
	return true, err
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanItem(r rowScanner) (db.Item, error) {
	var (
		it         db.Item
		tagsJSON   string
		missingInt int
		rating     sql.NullFloat64
		reviewUpd  sql.NullTime
		lastOpened sql.NullTime
	)
	err := r.Scan(
		&it.ID, &it.Title, &it.SortTitle, &it.Author, &it.Description, &it.Language, &it.Publisher,
		&it.PublishedDate, &it.Format, &it.MimeType, &it.FilePath, &it.StorageMode, &it.FileSize,
		&it.FileHash, &it.CoverPath, &it.PageCount, &tagsJSON, &it.MetadataJSON, &missingInt,
		&it.Status, &it.ProgressPct, &it.ProgressLoc, &rating, &it.ReviewText, &reviewUpd,
		&lastOpened, &it.AddedAt, &it.UpdatedAt,
	)
	if err != nil {
		return db.Item{}, err
	}
	it.Missing = missingInt != 0
	if rating.Valid {
		val := rating.Float64
		it.Rating = &val
	}
	if reviewUpd.Valid {
		t := reviewUpd.Time
		it.ReviewUpdated = &t
	}
	if lastOpened.Valid {
		t := lastOpened.Time
		it.LastOpenedAt = &t
	}
	if err := json.Unmarshal([]byte(tagsJSON), &it.Tags); err != nil || it.Tags == nil {
		it.Tags = []string{}
	}
	it.CollectionIDs = []string{}
	it.PopulateURLs()
	return it, nil
}

func (s *Service) loadItemCollectionMap() (map[string][]string, error) {
	rows, err := s.db.Query(`SELECT item_id, collection_id FROM collection_items`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	m := make(map[string][]string)
	for rows.Next() {
		var itemID, colID string
		if err := rows.Scan(&itemID, &colID); err != nil {
			return nil, err
		}
		m[itemID] = append(m[itemID], colID)
	}
	return m, rows.Err()
}

func (s *Service) getItemCollections(itemID string) ([]string, error) {
	rows, err := s.db.Query(`SELECT collection_id FROM collection_items WHERE item_id = ?`, itemID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var cid string
		if err := rows.Scan(&cid); err != nil {
			return nil, err
		}
		ids = append(ids, cid)
	}
	return ids, rows.Err()
}
