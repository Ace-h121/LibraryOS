package server

import (
	"bytes"
	"encoding/binary"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"testing"

	"libraryos/internal/db"
	"libraryos/internal/library"
	"libraryos/internal/paths"
)

func makeBox(typ string, payload []byte) []byte {
	buf := make([]byte, 8+len(payload))
	binary.BigEndian.PutUint32(buf[:4], uint32(len(buf)))
	copy(buf[4:8], typ)
	copy(buf[8:], payload)
	return buf
}

func makeTrak(handler string, sampleCount uint32) []byte {
	hdlr := make([]byte, 12)
	copy(hdlr[8:12], handler)

	stsz := make([]byte, 12)
	binary.BigEndian.PutUint32(stsz[8:12], sampleCount)

	stbl := makeBox("stbl", makeBox("stsz", stsz))
	minf := makeBox("minf", stbl)
	var mdiaPayload []byte
	mdiaPayload = append(mdiaPayload, makeBox("hdlr", hdlr)...)
	mdiaPayload = append(mdiaPayload, minf...)
	return makeBox("trak", makeBox("mdia", mdiaPayload))
}

func TestFindStaticVideoTrackOffsetsAndPatchedReads(t *testing.T) {
	ftyp := makeBox("ftyp", []byte("mp42\x00\x00\x00\x00"))
	sounTrak := makeTrak("soun", 335398)
	staticVideTrak := makeTrak("vide", 1)
	realVideTrak := makeTrak("vide", 240)
	textTrak := makeTrak("text", 12)
	covrAtom := makeBox("covr", makeBox("data", []byte("\x00\x00\x00\x0e\x00\x00\x00\x00fake-png")))
	ilst := makeBox("ilst", covrAtom)
	// `meta` is a FullBox (4-byte version/flags before child boxes).
	meta := makeBox("meta", append([]byte{0, 0, 0, 0}, ilst...))
	udta := makeBox("udta", meta)

	var moovPayload []byte
	moovPayload = append(moovPayload, sounTrak...)
	moovPayload = append(moovPayload, staticVideTrak...)
	moovPayload = append(moovPayload, realVideTrak...)
	moovPayload = append(moovPayload, textTrak...)
	moovPayload = append(moovPayload, udta...)
	moov := makeBox("moov", moovPayload)
	raw := append(append([]byte{}, ftyp...), moov...)

	p := filepath.Join(t.TempDir(), "book.m4b")
	if err := os.WriteFile(p, raw, 0o644); err != nil {
		t.Fatal(err)
	}
	f, err := os.Open(p)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()

	wantTrakOff := int64(len(ftyp) + 8 + len(sounTrak) + 4)
	wantCovrOff := int64(len(ftyp) + 8 + len(sounTrak) + len(staticVideTrak) + len(realVideTrak) + len(textTrak) + 8 + 8 + 4 + 8 + 4)
	patches := findStaticVideoTrackOffsets(f, int64(len(raw)))
	if len(patches) != 2 || patches[0] != wantTrakOff || patches[1] != wantCovrOff {
		t.Fatalf("got patches %v, want [%d %d]", patches, wantTrakOff, wantCovrOff)
	}

	// Read 3 bytes at a time so reads split right across the 4-byte "trak" / "covr" tags.
	pr := &patchedReadSeeker{file: f, patches: patches}
	var got bytes.Buffer
	chunk := make([]byte, 3)
	for {
		n, readErr := pr.Read(chunk)
		if n > 0 {
			got.Write(chunk[:n])
		}
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			t.Fatal(readErr)
		}
	}

	want := append([]byte{}, raw...)
	copy(want[wantTrakOff:wantTrakOff+4], "free")
	copy(want[wantCovrOff:wantCovrOff+4], "free")
	if !bytes.Equal(got.Bytes(), want) {
		t.Fatalf("patched stream mismatch:\n  got  %q\n  want %q", got.Bytes(), want)
	}

	// Confirm the original file on disk is completely unmodified.
	onDisk, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	if string(onDisk[wantTrakOff:wantTrakOff+4]) != "trak" {
		t.Fatalf("expected original trak on disk to stay unmodified, got %q", string(onDisk[wantTrakOff:wantTrakOff+4]))
	}
	if string(onDisk[wantCovrOff:wantCovrOff+4]) != "covr" {
		t.Fatalf("expected original covr on disk to stay unmodified, got %q", string(onDisk[wantCovrOff:wantCovrOff+4]))
	}
}

func TestMediaHandlerRangePatchesStaticVideoTrack(t *testing.T) {
	ftyp := makeBox("ftyp", []byte("mp42\x00\x00\x00\x00"))
	sounTrak := makeTrak("soun", 100)
	staticVideTrak := makeTrak("vide", 1)
	moov := makeBox("moov", append(append([]byte{}, sounTrak...), staticVideTrak...))
	raw := append(append([]byte{}, ftyp...), moov...)
	patchOff := int64(len(ftyp) + 8 + len(sounTrak) + 4)

	root := t.TempDir()
	appPaths, err := paths.Resolve(filepath.Join(root, "appdata"))
	if err != nil {
		t.Fatal(err)
	}
	conn, err := db.Open(appPaths.DBPath)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()

	bookPath := filepath.Join(root, "patched.m4b")
	if err := os.WriteFile(bookPath, raw, 0o644); err != nil {
		t.Fatal(err)
	}
	imp, err := library.NewService(conn, appPaths, library.DialogHooks{}).ImportFiles([]string{bookPath}, false)
	if err != nil || imp.Added != 1 {
		t.Fatalf("import failed: %+v %v", imp, err)
	}

	handler := NewMediaHandler(conn, appPaths.Covers, appPaths.Avatar).Middleware(http.NotFoundHandler())
	// Request a byte range starting midway through the "trak" tag ("rak").
	req := httptest.NewRequest(http.MethodGet, "/local/book/"+imp.ItemIDs[0], nil)
	req.Header.Set("Range", "bytes="+strconv.FormatInt(patchOff+1, 10)+"-"+strconv.FormatInt(patchOff+3, 10))
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusPartialContent {
		t.Fatalf("expected 206, got %d", rec.Code)
	}
	if body := rec.Body.String(); body != "ree" {
		t.Fatalf("expected patched range bytes %q, got %q", "ree", body)
	}

	// Verify over a real TCP connection (httptest.NewServer) where net/http uses ReaderFrom/sendfile
	// if WriteTo were promoted from *os.File.
	ts := httptest.NewServer(handler)
	defer ts.Close()
	resp, err := http.Get(ts.URL + "/local/book/" + imp.ItemIDs[0])
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	fullBody, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	if got := string(fullBody[patchOff : patchOff+4]); got != "free" {
		t.Fatalf("expected patched tag over real TCP to be %q, got %q", "free", got)
	}
}
