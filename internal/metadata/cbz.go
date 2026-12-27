package metadata

import (
	"archive/zip"
	"io"
	"path"
	"sort"
	"strings"
)

func extractCBZ(filePath string) (Extracted, error) {
	zr, err := zip.OpenReader(filePath)
	if err != nil {
		return Extracted{}, err
	}
	defer zr.Close()

	var images []*zip.File
	for _, f := range zr.File {
		if f.FileInfo().IsDir() {
			continue
		}
		if strings.HasPrefix(path.Base(f.Name), ".") || strings.Contains(f.Name, "__MACOSX") {
			continue
		}
		ext := strings.ToLower(path.Ext(f.Name))
		switch ext {
		case ".jpg", ".jpeg", ".png", ".webp", ".gif":
			images = append(images, f)
		}
	}

	sort.Slice(images, func(i, j int) bool {
		return strings.ToLower(images[i].Name) < strings.ToLower(images[j].Name)
	})

	out := Extracted{
		PageCount: len(images),
	}

	if len(images) > 0 {
		first := images[0]
		rc, err := first.Open()
		if err == nil {
			defer rc.Close()
			if data, err := io.ReadAll(io.LimitReader(rc, 12<<20)); err == nil {
				out.CoverBytes = data
				out.CoverExt = path.Ext(first.Name)
			}
		}
	}

	return out, nil
}
