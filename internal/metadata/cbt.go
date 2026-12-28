package metadata

import (
	"archive/tar"
	"io"
	"os"
	"path"
	"strings"
)

func extractCBT(filePath string) (Extracted, error) {
	f, err := os.Open(filePath)
	if err != nil {
		return Extracted{}, err
	}
	defer f.Close()

	tr := tar.NewReader(f)
	var (
		out      Extracted
		bestName string
	)
	for {
		hdr, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return Extracted{}, err
		}
		if hdr.Typeflag != tar.TypeReg {
			continue
		}
		if strings.HasPrefix(path.Base(hdr.Name), ".") || strings.Contains(hdr.Name, "__MACOSX") {
			continue
		}
		ext := strings.ToLower(path.Ext(hdr.Name))
		switch ext {
		case ".jpg", ".jpeg", ".png", ".webp", ".gif":
			out.PageCount++
			if bestName == "" || strings.ToLower(hdr.Name) < strings.ToLower(bestName) {
				if data, err := io.ReadAll(io.LimitReader(tr, 12<<20)); err == nil {
					bestName = hdr.Name
					out.CoverBytes = data
					out.CoverExt = ext
				}
			}
		}
	}

	return out, nil
}
