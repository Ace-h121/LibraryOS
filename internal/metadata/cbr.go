package metadata

import (
	"archive/zip"
	"fmt"
	"io"
	"os"
	"path"
	"sort"
	"strings"

	"github.com/nwaples/rardecode/v2"
)

// ComicPage describes a single readable image inside a comic archive (e.g., .cbr).
type ComicPage struct {
	Name string `json:"name"`
	Size int64  `json:"size"`
}

const (
	maxCoverBytes = 12 << 20 // 12 MiB cap for extracted cover thumbnails
	maxPageBytes  = 32 << 20 // 32 MiB cap for a single streamed comic page
)

// isZipMagic checks whether filePath starts with the ZIP local file header ("PK\x03\x04").
// Many real-world `.cbr` downloads are actually `.cbz` (ZIP) files renamed to `.cbr`.
func isZipMagic(filePath string) bool {
	f, err := os.Open(filePath)
	if err != nil {
		return false
	}
	defer f.Close()

	var magic [4]byte
	n, err := io.ReadFull(f, magic[:])
	if err != nil || n < 4 {
		return false
	}
	return magic[0] == 'P' && magic[1] == 'K' && magic[2] == 0x03 && magic[3] == 0x04
}

func extractCBR(filePath string) (Extracted, error) {
	if isZipMagic(filePath) {
		return extractCBZ(filePath)
	}

	f, err := os.Open(filePath)
	if err != nil {
		return Extracted{}, err
	}
	defer f.Close()

	rr, err := rardecode.NewReader(f)
	if err != nil {
		return Extracted{}, err
	}

	var (
		out      Extracted
		bestName string
	)

	for {
		hdr, err := rr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return Extracted{}, err
		}
		if hdr.IsDir || hdr.Encrypted {
			continue
		}
		name := normalizeComicName(hdr.Name)
		if !isComicImage(name) {
			continue
		}

		out.PageCount++
		if bestName == "" || strings.ToLower(name) < strings.ToLower(bestName) {
			if data, err := io.ReadAll(io.LimitReader(rr, maxCoverBytes)); err == nil {
				bestName = name
				out.CoverBytes = data
				out.CoverExt = path.Ext(name)
			}
		}
	}

	return out, nil
}

// ListCBRPages returns the sorted list of readable image entries inside a `.cbr`
// archive (supports both true RAR4/RAR5 and misnamed ZIP-based `.cbr` files).
func ListCBRPages(filePath string) ([]ComicPage, error) {
	if isZipMagic(filePath) {
		return listZipComicPages(filePath)
	}

	f, err := os.Open(filePath)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	rr, err := rardecode.NewReader(f)
	if err != nil {
		return nil, fmt.Errorf("open rar archive: %w", err)
	}

	pages := []ComicPage{}
	for {
		hdr, err := rr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("read rar entry: %w", err)
		}
		if hdr.IsDir || hdr.Encrypted {
			continue
		}
		name := normalizeComicName(hdr.Name)
		if !isComicImage(name) {
			continue
		}
		size := hdr.UnPackedSize
		if size < 0 {
			size = 0
		}
		pages = append(pages, ComicPage{Name: name, Size: size})
	}

	sort.Slice(pages, func(i, j int) bool {
		return strings.ToLower(pages[i].Name) < strings.ToLower(pages[j].Name)
	})
	return pages, nil
}

// ReadCBRPage streams the named comic image entry from a `.cbr` archive
// (supports both RAR4/RAR5 and misnamed ZIP-based `.cbr` files).
func ReadCBRPage(filePath, targetName string) ([]byte, string, error) {
	if isZipMagic(filePath) {
		return readZipComicPage(filePath, targetName)
	}

	f, err := os.Open(filePath)
	if err != nil {
		return nil, "", err
	}
	defer f.Close()

	rr, err := rardecode.NewReader(f)
	if err != nil {
		return nil, "", fmt.Errorf("open rar archive: %w", err)
	}

	want := normalizeComicName(targetName)
	for {
		hdr, err := rr.Next()
		if err == io.EOF {
			return nil, "", os.ErrNotExist
		}
		if err != nil {
			return nil, "", fmt.Errorf("read rar entry: %w", err)
		}
		if hdr.IsDir || hdr.Encrypted {
			continue
		}
		name := normalizeComicName(hdr.Name)
		if name != want {
			continue
		}
		data, err := io.ReadAll(io.LimitReader(rr, maxPageBytes))
		if err != nil {
			return nil, "", fmt.Errorf("extract rar page %s: %w", targetName, err)
		}
		return data, ImageMimeForExt(path.Ext(name)), nil
	}
}

func listZipComicPages(filePath string) ([]ComicPage, error) {
	zr, err := zip.OpenReader(filePath)
	if err != nil {
		return nil, fmt.Errorf("open zip-based cbr: %w", err)
	}
	defer zr.Close()

	pages := []ComicPage{}
	for _, zf := range zr.File {
		if zf.FileInfo().IsDir() {
			continue
		}
		name := normalizeComicName(zf.Name)
		if !isComicImage(name) {
			continue
		}
		pages = append(pages, ComicPage{Name: name, Size: int64(zf.UncompressedSize64)})
	}

	sort.Slice(pages, func(i, j int) bool {
		return strings.ToLower(pages[i].Name) < strings.ToLower(pages[j].Name)
	})
	return pages, nil
}

func readZipComicPage(filePath, targetName string) ([]byte, string, error) {
	zr, err := zip.OpenReader(filePath)
	if err != nil {
		return nil, "", fmt.Errorf("open zip-based cbr: %w", err)
	}
	defer zr.Close()

	want := normalizeComicName(targetName)
	for _, zf := range zr.File {
		if zf.FileInfo().IsDir() {
			continue
		}
		name := normalizeComicName(zf.Name)
		if name != want {
			continue
		}
		rc, err := zf.Open()
		if err != nil {
			return nil, "", err
		}
		defer rc.Close()

		data, err := io.ReadAll(io.LimitReader(rc, maxPageBytes))
		if err != nil {
			return nil, "", err
		}
		return data, ImageMimeForExt(path.Ext(name)), nil
	}
	return nil, "", os.ErrNotExist
}

func isComicImage(name string) bool {
	base := path.Base(name)
	if strings.HasPrefix(base, ".") || strings.Contains(name, "__MACOSX") {
		return false
	}
	switch strings.ToLower(path.Ext(name)) {
	case ".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".avif":
		return true
	default:
		return false
	}
}

// normalizeComicName converts backslashes to slashes and lowercases the extension
// suffix so foliate-js/comic-book.js matches uppercase filenames like PAGE01.JPG.
func normalizeComicName(name string) string {
	clean := path.Clean(strings.ReplaceAll(name, "\\", "/"))
	ext := path.Ext(clean)
	if ext == "" {
		return clean
	}
	return strings.TrimSuffix(clean, ext) + strings.ToLower(ext)
}

// ImageMimeForExt returns a Content-Type header value for common comic image extensions.
func ImageMimeForExt(ext string) string {
	switch strings.ToLower(ext) {
	case ".png":
		return "image/png"
	case ".webp":
		return "image/webp"
	case ".gif":
		return "image/gif"
	case ".bmp":
		return "image/bmp"
	case ".avif":
		return "image/avif"
	case ".svg":
		return "image/svg+xml"
	default:
		return "image/jpeg"
	}
}
