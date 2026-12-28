package metadata

import (
	"archive/tar"
	"archive/zip"
	"os"
	"path/filepath"
	"testing"
)

func TestExtractEPUB(t *testing.T) {
	dir := t.TempDir()
	epubPath := filepath.Join(dir, "sample.epub")

	// Build a minimal valid EPUB archive with container.xml, OPF metadata, and a PNG cover.
	f, err := os.Create(epubPath)
	if err != nil {
		t.Fatal(err)
	}
	zw := zip.NewWriter(f)

	writeEntry := func(name, content string) {
		t.Helper()
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(content)); err != nil {
			t.Fatal(err)
		}
	}

	writeEntry("META-INF/container.xml", `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`)

	writeEntry("OEBPS/content.opf", `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Dune</dc:title>
    <dc:creator>Frank Herbert</dc:creator>
    <dc:description>&lt;p&gt;Desert planet politics.&lt;/p&gt;</dc:description>
    <dc:language>en</dc:language>
    <dc:subject>Sci-Fi</dc:subject>
  </metadata>
  <manifest>
    <item id="cover" href="images/cover.png" media-type="image/png" properties="cover-image"/>
  </manifest>
</package>`)

	writeEntry("OEBPS/images/cover.png", "fake-png-bytes")
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}

	got := Extract(epubPath)
	if got.Format != "epub" {
		t.Fatalf("expected format epub, got %q", got.Format)
	}
	if got.Title != "Dune" {
		t.Fatalf("expected title Dune, got %q", got.Title)
	}
	if got.Author != "Frank Herbert" {
		t.Fatalf("expected author Frank Herbert, got %q", got.Author)
	}
	if got.Description != "Desert planet politics." {
		t.Fatalf("expected stripped HTML description, got %q", got.Description)
	}
	if string(got.CoverBytes) != "fake-png-bytes" || got.CoverExt != ".png" {
		t.Fatalf("unexpected cover extraction: %q (%s)", string(got.CoverBytes), got.CoverExt)
	}
}

func TestExtractCBZ(t *testing.T) {
	dir := t.TempDir()
	cbzPath := filepath.Join(dir, "issue_01.cbz")

	f, err := os.Create(cbzPath)
	if err != nil {
		t.Fatal(err)
	}
	zw := zip.NewWriter(f)
	for _, name := range []string{"02.jpg", "01.jpg", "03.png"} {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = w.Write([]byte("img-" + name))
	}
	_ = zw.Close()
	_ = f.Close()

	got := Extract(cbzPath)
	if got.Format != "cbz" || got.PageCount != 3 {
		t.Fatalf("expected cbz with 3 pages, got %s (%d)", got.Format, got.PageCount)
	}
	if string(got.CoverBytes) != "img-01.jpg" {
		t.Fatalf("expected first sorted image as cover, got %q", string(got.CoverBytes))
	}
}

func TestExtractCBT(t *testing.T) {
	dir := t.TempDir()
	cbtPath := filepath.Join(dir, "issue_01.cbt")

	f, err := os.Create(cbtPath)
	if err != nil {
		t.Fatal(err)
	}
	tw := tar.NewWriter(f)
	for _, name := range []string{"02.jpg", "01.png", ".hidden.jpg", "03.webp"} {
		body := []byte("img-" + name)
		hdr := &tar.Header{
			Name:     name,
			Mode:     0o644,
			Size:     int64(len(body)),
			Typeflag: tar.TypeReg,
		}
		if err := tw.WriteHeader(hdr); err != nil {
			t.Fatal(err)
		}
		if _, err := tw.Write(body); err != nil {
			t.Fatal(err)
		}
	}
	if err := tw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}

	got := Extract(cbtPath)
	if got.Format != "cbt" || got.PageCount != 3 {
		t.Fatalf("expected cbt with 3 pages, got %s (%d)", got.Format, got.PageCount)
	}
	if string(got.CoverBytes) != "img-01.png" || got.CoverExt != ".png" {
		t.Fatalf("expected first sorted image as cover, got %q (%s)", string(got.CoverBytes), got.CoverExt)
	}
}

func TestZipDisguisedCBR(t *testing.T) {
	dir := t.TempDir()
	cbrPath := filepath.Join(dir, "misnamed.cbr")

	f, err := os.Create(cbrPath)
	if err != nil {
		t.Fatal(err)
	}
	zw := zip.NewWriter(f)
	for _, name := range []string{"02.JPG", "01.PNG"} {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = w.Write([]byte("zip-" + name))
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}

	got := Extract(cbrPath)
	if got.Format != "cbr" || got.PageCount != 2 {
		t.Fatalf("expected cbr with 2 pages, got %s (%d)", got.Format, got.PageCount)
	}
	pages, err := ListCBRPages(cbrPath)
	if err != nil || len(pages) != 2 || pages[0].Name != "01.png" {
		t.Fatalf("unexpected pages: %+v (err=%v)", pages, err)
	}
	data, mime, err := ReadCBRPage(cbrPath, "02.jpg")
	if err != nil || string(data) != "zip-02.JPG" || mime != "image/jpeg" {
		t.Fatalf("unexpected page read: %q %q (err=%v)", string(data), mime, err)
	}
}

func TestExtractMarkdownAndHTML(t *testing.T) {
	dir := t.TempDir()
	mdPath := filepath.Join(dir, "notes.md")
	_ = os.WriteFile(mdPath, []byte("# Field Notes\n\nBody text."), 0o644)

	md := Extract(mdPath)
	if md.Title != "Field Notes" || md.Format != "md" {
		t.Fatalf("unexpected markdown extraction: %+v", md)
	}

	htmlPath := filepath.Join(dir, "guide.html")
	_ = os.WriteFile(htmlPath, []byte("<html><head><title>Offline Guide &mdash; Ed.&#8217;s</title></head><body>Hi</body></html>"), 0o644)
	html := Extract(htmlPath)
	if html.Title != "Offline Guide — Ed.’s" || html.Format != "html" {
		t.Fatalf("unexpected html extraction: %+v", html)
	}
}

func TestSaveManagedImageReplacesOldExtension(t *testing.T) {
	dir := t.TempDir()
	first, err := SaveManagedImage(dir, "item-1", []byte("png"), ".png", "")
	if err != nil {
		t.Fatal(err)
	}
	second, err := SaveManagedImage(dir, "item-1", []byte("jpg"), ".jpg", first)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(first); !os.IsNotExist(err) {
		t.Fatalf("expected old cover %s to be deleted", first)
	}
	if _, err := os.Stat(second); err != nil {
		t.Fatalf("expected new cover %s to exist: %v", second, err)
	}
}
