// Package metadata extracts book metadata, cover images, and content hashes
// from local digital book files without requiring CGo.
package metadata

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"github.com/simonhull/audiometa"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// Extracted holds metadata discovered from a local book file.
type Extracted struct {
	Title         string
	Author        string
	Description   string
	Language      string
	Publisher     string
	PublishedDate string
	Format        string
	MimeType      string
	PageCount     int
	Tags          []string
	CoverBytes    []byte
	CoverExt      string
	Chapters      []audiometa.Chapter
}

var formatMime = map[string]string{
	"epub":  "application/epub+zip",
	"pdf":   "application/pdf",
	"mobi":  "application/x-mobipocket-ebook",
	"azw":   "application/vnd.amazon.ebook",
	"azw3":  "application/x-mobi8-ebook",
	"kf8":   "application/x-mobi8-ebook",
	"fb2":   "application/x-fictionbook+xml",
	"cbz":   "application/vnd.comicbook+zip",
	"cbr":   "application/vnd.comicbook-rar",
	"cbt":   "application/vnd.comicbook+tar",
	"txt":   "text/plain; charset=utf-8",
	"md":    "text/markdown; charset=utf-8",
	"html":  "text/html; charset=utf-8",
	"htm":   "text/html; charset=utf-8",
	"djvu":  "image/vnd.djvu",
	"rtf":   "application/rtf",
	"mp3":   "audio/mpeg",
	"m4b":   "audio/mp4",
	"m4a":   "audio/mp4",
	"other": "application/octet-stream",
}

// SupportedExtensions defines extensions scanned from watched folders.
var SupportedExtensions = map[string]string{
	".epub": "epub",
	".pdf":  "pdf",
	".mobi": "mobi",
	".azw":  "azw",
	".azw3": "azw3",
	".kf8":  "kf8",
	".fb2":  "fb2",
	".cbz":  "cbz",
	".cbr":  "cbr",
	".txt":  "txt",
	".md":   "md",
	".html": "html",
	".htm":  "html",
	".djvu": "djvu",
	".rtf":  "rtf",
	".cbt":  "cbt",
	".m4b":  "m4b",
	".m4a":  "m4a",
	".mp3":  "mp3",
}

// BuiltinReadableFormats are rendered inside LibraryOS's built-in reader.
var BuiltinReadableFormats = map[string]bool{
	"epub": true,
	"pdf":  true,
	"mobi": true,
	"azw":  true,
	"azw3": true,
	"kf8":  true,
	"fb2":  true,
	"cbz":  true,
	"cbt":  true,
	"cbr":  true,
	"txt":  true,
	"md":   true,
	"html": true,
	"mp3":  true,
	"m4b":  true,
	"m4a":  true,
}

// BuiltinFormats returns the sorted list of formats rendered inside LibraryOS.
func BuiltinFormats() []string {
	out := make([]string, 0, len(BuiltinReadableFormats))
	for f, ok := range BuiltinReadableFormats {
		if ok {
			out = append(out, f)
		}
	}
	sort.Strings(out)
	return out
}

// SupportedFormats returns the sorted, deduplicated list of supported format names.
func SupportedFormats() []string {
	seen := make(map[string]struct{}, len(SupportedExtensions))
	for _, f := range SupportedExtensions {
		seen[f] = struct{}{}
	}
	out := make([]string, 0, len(seen))
	for f := range seen {
		out = append(out, f)
	}
	sort.Strings(out)
	return out
}

// SupportedFileFilterPattern builds a semicolon-delimited glob pattern (e.g. "*.epub;*.pdf")
// from SupportedExtensions so OS file pickers stay in sync with DetectFormat.
func SupportedFileFilterPattern() string {
	exts := make([]string, 0, len(SupportedExtensions))
	for ext := range SupportedExtensions {
		exts = append(exts, "*"+ext)
	}
	sort.Strings(exts)
	return strings.Join(exts, ";")
}

// DetectFormat returns the normalized format string and MIME type for a path.
func DetectFormat(path string) (string, string) {
	lower := strings.ToLower(path)
	if strings.HasSuffix(lower, ".fb2.zip") {
		return "fb2", "application/x-fictionbook+xml"
	}
	ext := strings.ToLower(filepath.Ext(lower))
	if f, ok := SupportedExtensions[ext]; ok {
		return f, formatMime[f]
	}
	return "other", formatMime["other"]
}

// Extract inspects a local book file and extracts metadata and optional cover bytes.
// It never fails fatally just because metadata is missing — it falls back to filename heuristics.
func Extract(path string) Extracted {
	format, mime := DetectFormat(path)
	base := Extracted{
		Title:    TitleFromFilename(path),
		Format:   format,
		MimeType: mime,
		Tags:     []string{},
	}

	var (
		parsed Extracted
		err    error
	)

	switch format {
	case "epub":
		parsed, err = extractEPUB(path)
	case "cbz":
		parsed, err = extractCBZ(path)
	case "cbt":
		parsed, err = extractCBT(path)
	case "cbr":
		parsed, err = extractCBR(path)
	case "m4a", "m4b", "mp3":
		parsed, err = ExtractAudio(path)
	case "txt", "md", "html":
		parsed, err = extractText(path, format)
	default:
		return base
	}

	if err != nil {
		return base
	}

	if strings.TrimSpace(parsed.Title) != "" {
		base.Title = strings.TrimSpace(parsed.Title)
	}
	base.Author = strings.TrimSpace(parsed.Author)
	base.Description = strings.TrimSpace(parsed.Description)
	base.Language = strings.TrimSpace(parsed.Language)
	base.Publisher = strings.TrimSpace(parsed.Publisher)
	base.PublishedDate = strings.TrimSpace(parsed.PublishedDate)
	base.PageCount = parsed.PageCount
	base.Chapters = parsed.Chapters
	if len(parsed.Tags) > 0 {
		base.Tags = parsed.Tags
	}
	if len(parsed.CoverBytes) > 0 {
		base.CoverBytes = parsed.CoverBytes
		base.CoverExt = NormalizeImageExt(parsed.CoverExt)
	}

	return base
}

var sepRe = regexp.MustCompile(`[_\.]+`)
var spaceRe = regexp.MustCompile(`\s+`)

// TitleFromFilename creates a readable fallback title from a file path.
func TitleFromFilename(path string) string {
	name := filepath.Base(path)
	lower := strings.ToLower(name)
	if strings.HasSuffix(lower, ".fb2.zip") {
		name = name[:len(name)-len(".fb2.zip")]
	} else {
		ext := filepath.Ext(name)
		name = strings.TrimSuffix(name, ext)
	}
	name = sepRe.ReplaceAllString(name, " ")
	name = spaceRe.ReplaceAllString(name, " ")
	name = strings.TrimSpace(name)
	if name == "" {
		return "Untitled"
	}
	return name
}

// SortTitle normalizes a title for sorting (ignores leading English articles).
func SortTitle(title string) string {
	lower := strings.ToLower(strings.TrimSpace(title))
	for _, prefix := range []string{"the ", "a ", "an "} {
		if strings.HasPrefix(lower, prefix) {
			return strings.TrimSpace(lower[len(prefix):])
		}
	}
	return lower
}

// SaveCover writes cover bytes into coversDir under {id}{ext} and returns the full path.
func SaveCover(coversDir, id string, data []byte, ext string) (string, error) {
	return SaveManagedImage(coversDir, id, data, ext, "")
}

// SaveManagedImage writes image bytes into dir under {name}{ext}, optionally
// removing oldPath if its path differs (so replacing .png with .jpg leaves no stale file).
func SaveManagedImage(dir, name string, data []byte, ext, oldPath string) (string, error) {
	if len(data) == 0 {
		return "", nil
	}
	ext = NormalizeImageExt(ext)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", fmt.Errorf("create image dir %s: %w", dir, err)
	}
	target := filepath.Join(dir, name+ext)
	if oldPath != "" && oldPath != target {
		_ = os.Remove(oldPath)
	}
	if err := os.WriteFile(target, data, 0o644); err != nil {
		return "", fmt.Errorf("write image %s: %w", target, err)
	}
	return target, nil
}

// PartialSHA256 hashes file size + first 1 MiB + last 1 MiB for fast deduplication.
func PartialSHA256(path string) (string, int64, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", 0, err
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil {
		return "", 0, err
	}
	size := info.Size()

	const chunk int64 = 1 << 20 // 1 MiB
	h := sha256.New()
	_, _ = fmt.Fprintf(h, "%d:", size)

	if size <= chunk*2 {
		if _, err := io.Copy(h, f); err != nil {
			return "", size, err
		}
	} else {
		if _, err := io.CopyN(h, f, chunk); err != nil {
			return "", size, err
		}
		if _, err := f.Seek(size-chunk, io.SeekStart); err != nil {
			return "", size, err
		}
		if _, err := io.CopyN(h, f, chunk); err != nil {
			return "", size, err
		}
	}

	return hex.EncodeToString(h.Sum(nil)), size, nil
}

// NormalizeImageExt normalizes common raster/SVG image extensions and defaults unknown values to .jpg.
func NormalizeImageExt(ext string) string {
	ext = strings.ToLower(strings.TrimSpace(ext))
	if ext != "" && !strings.HasPrefix(ext, ".") {
		ext = "." + ext
	}
	switch ext {
	case ".jpg", ".jpeg":
		return ".jpg"
	case ".png", ".webp", ".gif", ".svg":
		return ext
	default:
		return ".jpg"
	}
}
