package metadata

import (
	"archive/zip"
	"encoding/xml"
	"fmt"
	"io"
	"net/url"
	"path"
	"regexp"
	"strings"
)

type epubContainer struct {
	Rootfiles []struct {
		FullPath string `xml:"full-path,attr"`
	} `xml:"rootfiles>rootfile"`
}

type epubPackage struct {
	Metadata epubMetadata `xml:"metadata"`
	Manifest epubManifest `xml:"manifest"`
}

type epubMetadata struct {
	Titles      []string       `xml:"title"`
	Creators    []string       `xml:"creator"`
	Description string         `xml:"description"`
	Languages   []string       `xml:"language"`
	Publishers  []string       `xml:"publisher"`
	Dates       []string       `xml:"date"`
	Subjects    []string       `xml:"subject"`
	Metas       []epubMetaItem `xml:"meta"`
}

type epubMetaItem struct {
	Name    string `xml:"name,attr"`
	Content string `xml:"content,attr"`
}

type epubManifest struct {
	Items []epubManifestItem `xml:"item"`
}

type epubManifestItem struct {
	ID         string `xml:"id,attr"`
	Href       string `xml:"href,attr"`
	MediaType  string `xml:"media-type,attr"`
	Properties string `xml:"properties,attr"`
}

func extractEPUB(filePath string) (Extracted, error) {
	zr, err := zip.OpenReader(filePath)
	if err != nil {
		return Extracted{}, err
	}
	defer zr.Close()

	files := make(map[string]*zip.File, len(zr.File))
	for _, f := range zr.File {
		files[path.Clean(strings.ReplaceAll(f.Name, "\\", "/"))] = f
	}

	containerData, err := readZipEntry(files, "META-INF/container.xml", 1<<20)
	if err != nil {
		return Extracted{}, err
	}

	var container epubContainer
	if err := xml.Unmarshal(containerData, &container); err != nil || len(container.Rootfiles) == 0 {
		return Extracted{}, fmt.Errorf("invalid container.xml")
	}

	opfPath := path.Clean(container.Rootfiles[0].FullPath)
	opfData, err := readZipEntry(files, opfPath, 8<<20)
	if err != nil {
		return Extracted{}, err
	}

	var pkg epubPackage
	if err := xml.Unmarshal(opfData, &pkg); err != nil {
		return Extracted{}, err
	}

	out := Extracted{}
	if len(pkg.Metadata.Titles) > 0 {
		out.Title = pkg.Metadata.Titles[0]
	}
	if len(pkg.Metadata.Creators) > 0 {
		out.Author = strings.Join(pkg.Metadata.Creators, ", ")
	}
	out.Description = stripSimpleHTML(pkg.Metadata.Description)
	if len(pkg.Metadata.Languages) > 0 {
		out.Language = pkg.Metadata.Languages[0]
	}
	if len(pkg.Metadata.Publishers) > 0 {
		out.Publisher = pkg.Metadata.Publishers[0]
	}
	if len(pkg.Metadata.Dates) > 0 {
		out.PublishedDate = pkg.Metadata.Dates[0]
	}
	for _, s := range pkg.Metadata.Subjects {
		s = strings.TrimSpace(s)
		if s != "" {
			out.Tags = append(out.Tags, s)
		}
	}

	// Find cover item: OPF3 properties="cover-image" or OPF2 <meta name="cover" content="id">
	coverID := ""
	for _, m := range pkg.Metadata.Metas {
		if strings.EqualFold(m.Name, "cover") && m.Content != "" {
			coverID = m.Content
			break
		}
	}

	var coverItem *epubManifestItem
	for i := range pkg.Manifest.Items {
		it := &pkg.Manifest.Items[i]
		if hasWord(it.Properties, "cover-image") {
			coverItem = it
			break
		}
		if coverID != "" && it.ID == coverID && strings.HasPrefix(it.MediaType, "image/") {
			coverItem = it
		}
	}
	if coverItem == nil {
		// Fallback heuristic: manifest item whose id or href contains "cover"
		for i := range pkg.Manifest.Items {
			it := &pkg.Manifest.Items[i]
			if !strings.HasPrefix(it.MediaType, "image/") {
				continue
			}
			if strings.Contains(strings.ToLower(it.ID), "cover") || strings.Contains(strings.ToLower(it.Href), "cover") {
				coverItem = it
				break
			}
		}
	}

	if coverItem != nil {
		href := coverItem.Href
		if decoded, err := url.PathUnescape(href); err == nil {
			href = decoded
		}
		coverEntry := path.Clean(path.Join(path.Dir(opfPath), href))
		if data, err := readZipEntry(files, coverEntry, 12<<20); err == nil {
			out.CoverBytes = data
			out.CoverExt = extFromMimeOrPath(coverItem.MediaType, coverEntry)
		}
	}

	return out, nil
}

func readZipEntry(files map[string]*zip.File, name string, maxBytes int64) ([]byte, error) {
	f, ok := files[name]
	if !ok {
		return nil, fmt.Errorf("zip entry not found: %s", name)
	}
	rc, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	return io.ReadAll(io.LimitReader(rc, maxBytes))
}

func hasWord(list, target string) bool {
	for _, w := range strings.Fields(list) {
		if w == target {
			return true
		}
	}
	return false
}

func extFromMimeOrPath(mime, p string) string {
	switch strings.ToLower(mime) {
	case "image/png":
		return ".png"
	case "image/webp":
		return ".webp"
	case "image/gif":
		return ".gif"
	case "image/svg+xml":
		return ".svg"
	case "image/jpeg", "image/jpg":
		return ".jpg"
	default:
		return path.Ext(p)
	}
}

var htmlTagRe = regexp.MustCompile(`<[^>]+>`)

func stripSimpleHTML(s string) string {
	s = htmlTagRe.ReplaceAllString(s, " ")
	s = strings.ReplaceAll(s, "&amp;", "&")
	s = strings.ReplaceAll(s, "&lt;", "<")
	s = strings.ReplaceAll(s, "&gt;", ">")
	s = strings.ReplaceAll(s, "&quot;", `"`)
	s = strings.ReplaceAll(s, "&#39;", "'")
	s = strings.ReplaceAll(s, "&nbsp;", " ")
	return strings.TrimSpace(spaceRe.ReplaceAllString(s, " "))
}
