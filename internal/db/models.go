package db

import "time"

// Reading status constants.
const (
	StatusUnstarted = "unstarted"
	StatusReading   = "reading"
	StatusFinished  = "finished"
	StatusReference = "reference"
	StatusDropped   = "dropped"
)

// Storage mode constants.
const (
	StorageReference = "reference"
	StorageManaged   = "managed"
)

// ValidStatuses contains all allowed item statuses.
var ValidStatuses = map[string]bool{
	StatusUnstarted: true,
	StatusReading:   true,
	StatusFinished:  true,
	StatusReference: true,
	StatusDropped:   true,
}

// MaxReviewLength is the single source of truth for the maximum short-review length.
const MaxReviewLength = 2000

// StatusOrder lists all valid reading statuses in display order.
var StatusOrder = []string{
	StatusUnstarted,
	StatusReading,
	StatusFinished,
	StatusReference,
	StatusDropped,
}

// AppCapabilities exposes backend-owned format lists and validation limits
// to the frontend via Wails bindings so neither side duplicates them.
type AppCapabilities struct {
	SupportedFormats []string `json:"supportedFormats"`
	BuiltinFormats   []string `json:"builtinFormats"`
	Statuses         []string `json:"statuses"`
	MaxReviewLength  int      `json:"maxReviewLength"`
}

// Profile represents the single local user profile.
type Profile struct {
	ID          int       `json:"id"`
	DisplayName string    `json:"displayName"`
	Bio         string    `json:"bio"`
	AvatarPath  string    `json:"avatarPath"`
	AvatarURL   string    `json:"avatarUrl"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

// WatchedFolder represents a user directory scanned for digital books.
type WatchedFolder struct {
	ID          int64      `json:"id"`
	Path        string     `json:"path"`
	Label       string     `json:"label"`
	Enabled     bool       `json:"enabled"`
	LastScanned *time.Time `json:"lastScanned,omitempty"`
}

// Item represents a book or readable document in the library.
type Item struct {
	ID            string     `json:"id"`
	Title         string     `json:"title"`
	SortTitle     string     `json:"sortTitle"`
	Author        string     `json:"author"`
	Description   string     `json:"description"`
	Language      string     `json:"language"`
	Publisher     string     `json:"publisher"`
	PublishedDate string     `json:"publishedDate"`
	Format        string     `json:"format"`
	MimeType      string     `json:"mimeType"`
	FilePath      string     `json:"filePath"`
	StorageMode   string     `json:"storageMode"`
	FileSize      int64      `json:"fileSize"`
	FileHash      string     `json:"fileHash"`
	CoverPath     string     `json:"coverPath"`
	CoverURL      string     `json:"coverUrl"`
	PageCount     int        `json:"pageCount"`
	Tags          []string   `json:"tags"`
	MetadataJSON  string     `json:"metadataJson"`
	Missing       bool       `json:"missing"`
	Status        string     `json:"status"`
	ProgressPct   float64    `json:"progressPct"`
	ProgressLoc   string     `json:"progressLoc"`
	Rating        *float64   `json:"rating"`
	ReviewText    string     `json:"reviewText"`
	ReviewUpdated *time.Time `json:"reviewUpdated,omitempty"`
	LastOpenedAt  *time.Time `json:"lastOpenedAt,omitempty"`
	AddedAt       time.Time  `json:"addedAt"`
	UpdatedAt     time.Time  `json:"updatedAt"`
	CollectionIDs []string   `json:"collectionIds"`
}

// Collection represents a user-defined shelf/collection of items.
type Collection struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
	SortOrder   int       `json:"sortOrder"`
	ItemCount   int       `json:"itemCount"`
	CreatedAt   time.Time `json:"createdAt"`
}

// ItemQuery filters and sorts items returned by the library service.
type ItemQuery struct {
	Search       string  `json:"search"`
	Format       string  `json:"format"`
	Status       string  `json:"status"`
	CollectionID string  `json:"collectionId"`
	MinRating    float64 `json:"minRating"`
	SortBy       string  `json:"sortBy"`  // title, author, added, opened, rating, size
	SortDir      string  `json:"sortDir"` // asc, desc
	Limit        int     `json:"limit"`
	Offset       int     `json:"offset"`
}

// ImportResult summarizes a batch import or folder scan.
type ImportResult struct {
	Added   int      `json:"added"`
	Skipped int      `json:"skipped"`
	Missing int      `json:"missing"`
	Errors  []string `json:"errors"`
	ItemIDs []string `json:"itemIds"`
}

// ReadingStats aggregates metrics for the profile view.
type ReadingStats struct {
	TotalItems    int            `json:"totalItems"`
	ReadingCount  int            `json:"readingCount"`
	FinishedCount int            `json:"finishedCount"`
	RatedCount    int            `json:"ratedCount"`
	ReviewedCount int            `json:"reviewedCount"`
	AverageRating float64        `json:"averageRating"`
	ByFormat      map[string]int `json:"byFormat"`
	TotalBytes    int64          `json:"totalBytes"`
}

// BackupPayload is the portable offline JSON backup format.
type BackupPayload struct {
	Version     int                `json:"version"`
	ExportedAt  time.Time          `json:"exportedAt"`
	Profile     Profile            `json:"profile"`
	Settings    map[string]string  `json:"settings"`
	Collections []Collection       `json:"collections"`
	Items       []BackupItemRecord `json:"items"`
}

// BackupItemRecord stores portable user annotations matched by file_hash or file_path.
type BackupItemRecord struct {
	FileHash      string     `json:"fileHash"`
	FilePath      string     `json:"filePath"`
	Title         string     `json:"title"`
	Author        string     `json:"author"`
	Description   string     `json:"description"`
	Tags          []string   `json:"tags"`
	Status        string     `json:"status"`
	ProgressPct   float64    `json:"progressPct"`
	ProgressLoc   string     `json:"progressLoc"`
	Rating        *float64   `json:"rating"`
	ReviewText    string     `json:"reviewText"`
	ReviewUpdated *time.Time `json:"reviewUpdated,omitempty"`
	LastOpenedAt  *time.Time `json:"lastOpenedAt,omitempty"`
	Collections   []string   `json:"collections"`
}

// PopulateURLs fills frontend media URLs for an item.
func (it *Item) PopulateURLs() {
	if it.CoverPath != "" {
		it.CoverURL = "/local/cover/" + it.ID
	} else {
		it.CoverURL = ""
	}
}

// PopulateURLs fills the frontend media URL for the profile avatar.
func (p *Profile) PopulateURLs() {
	if p.AvatarPath != "" {
		p.AvatarURL = "/local/avatar"
	} else {
		p.AvatarURL = ""
	}
}
