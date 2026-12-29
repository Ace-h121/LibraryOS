package server

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"libraryos/internal/db"
	"libraryos/internal/library"
	"libraryos/internal/paths"
)

func TestMediaHandlerStreamsAudioWithRange(t *testing.T) {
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

	for _, tc := range []struct {
		name     string
		wantMime string
	}{
		{"sample.mp3", "audio/mpeg"},
		{"sample.m4a", "audio/mp4"},
		{"sample.m4b", "audio/mp4"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			// Unique bytes per format so PartialSHA256 deduplication imports all three;
			// invalid headers make Extract fall back without hitting the missing-artwork panic.
			audioBytes := []byte("0123456789ABCDEF-" + tc.name)
			p := filepath.Join(root, tc.name)
			if err := os.WriteFile(p, audioBytes, 0o644); err != nil {
				t.Fatal(err)
			}
			imp, err := library.NewService(conn, appPaths, library.DialogHooks{}).ImportFiles([]string{p}, false)
			if err != nil || imp.Added != 1 {
				t.Fatalf("import %s failed: %+v %v", tc.name, imp, err)
			}

			mh := NewMediaHandler(conn, appPaths.Covers, appPaths.Avatar)
			handler := mh.Middleware(http.NotFoundHandler())

			req := httptest.NewRequest(http.MethodGet, "/local/book/"+imp.ItemIDs[0], nil)
			req.Header.Set("Range", "bytes=5-14")
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)

			if rec.Code != http.StatusPartialContent {
				t.Fatalf("expected 206 Partial Content, got %d", rec.Code)
			}
			if gotMime := rec.Header().Get("Content-Type"); gotMime != tc.wantMime {
				t.Fatalf("expected Content-Type %q, got %q", tc.wantMime, gotMime)
			}
			if gotRange := rec.Header().Get("Content-Range"); gotRange == "" {
				t.Fatal("expected Content-Range header on 206 response")
			}
			body, _ := io.ReadAll(rec.Result().Body)
			if string(body) != string(audioBytes[5:15]) {
				t.Fatalf("expected %q, got %q", string(audioBytes[5:15]), string(body))
			}
		})
	}
}
