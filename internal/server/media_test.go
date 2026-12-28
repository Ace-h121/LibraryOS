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

func TestMediaHandlerRangeAndSecurity(t *testing.T) {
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

	bookPath := filepath.Join(root, "range.txt")
	_ = os.WriteFile(bookPath, []byte("0123456789ABCDEF"), 0o644)
	imp, err := library.NewService(conn, appPaths, library.DialogHooks{}).ImportFiles([]string{bookPath}, false)
	if err != nil || imp.Added != 1 {
		t.Fatalf("import failed: %+v %v", imp, err)
	}

	mh := NewMediaHandler(conn, appPaths.Covers, appPaths.Avatar)
	handler := mh.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusTeapot)
	}))

	// 1. Valid Range request should return 206 Partial Content.
	req := httptest.NewRequest(http.MethodGet, "/local/book/"+imp.ItemIDs[0], nil)
	req.Header.Set("Range", "bytes=0-4")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusPartialContent {
		t.Fatalf("expected 206, got %d", rec.Code)
	}
	body, _ := io.ReadAll(rec.Result().Body)
	if string(body) != "01234" {
		t.Fatalf("expected bytes 01234, got %q", string(body))
	}

	// 2. Path traversal attempt must be rejected with 400.
	badReq := httptest.NewRequest(http.MethodGet, "/local/book/../etc/passwd", nil)
	badRec := httptest.NewRecorder()
	handler.ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for traversal attempt, got %d", badRec.Code)
	}

	// 3. Non-GET/HEAD requests to /local/* must be rejected with 405.
	postReq := httptest.NewRequest(http.MethodPost, "/local/book/"+imp.ItemIDs[0], nil)
	postRec := httptest.NewRecorder()
	handler.ServeHTTP(postRec, postReq)
	if postRec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for POST, got %d", postRec.Code)
	}

	// 4. Directory root path must not be served by isWithinDir.
	if isWithinDir(appPaths.Covers, appPaths.Covers) {
		t.Fatal("expected isWithinDir to reject the directory root itself")
	}
}
