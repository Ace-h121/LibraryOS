package settings

import (
	"os"
	"path/filepath"
	"testing"

	"libraryos/internal/db"
	"libraryos/internal/paths"
)

func TestBrandIconSetReplaceAndClear(t *testing.T) {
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

	svc := NewService(conn, appPaths.Avatar, DialogHooks{})

	// 1. Save a PNG icon.
	pngSrc := filepath.Join(root, "logo.png")
	if err := os.WriteFile(pngSrc, []byte("fake-png"), 0o644); err != nil {
		t.Fatal(err)
	}
	got, err := svc.SetBrandIconFromPath(pngSrc)
	if err != nil {
		t.Fatalf("SetBrandIconFromPath png failed: %v", err)
	}
	if got["ui_brand_icon_kind"] != "custom" {
		t.Fatalf("expected custom icon kind, got %q", got["ui_brand_icon_kind"])
	}
	oldPath := got["ui_brand_icon_path"]
	if _, err := os.Stat(oldPath); err != nil {
		t.Fatalf("expected saved icon at %s: %v", oldPath, err)
	}

	// 2. Replacing with a different extension removes the stale file.
	svgSrc := filepath.Join(root, "logo.svg")
	if err := os.WriteFile(svgSrc, []byte("<svg></svg>"), 0o644); err != nil {
		t.Fatal(err)
	}
	got2, err := svc.SetBrandIconFromPath(svgSrc)
	if err != nil {
		t.Fatalf("SetBrandIconFromPath svg failed: %v", err)
	}
	if _, err := os.Stat(oldPath); !os.IsNotExist(err) {
		t.Fatalf("expected old png icon to be cleaned up")
	}
	newPath := got2["ui_brand_icon_path"]

	// 3. Clearing removes the file and reverts to fallback built-in kind.
	got3, err := svc.ClearBrandIcon("sparkles")
	if err != nil {
		t.Fatalf("ClearBrandIcon failed: %v", err)
	}
	if got3["ui_brand_icon_kind"] != "sparkles" || got3["ui_brand_icon_path"] != "" {
		t.Fatalf("unexpected cleared settings: %+v", got3)
	}
	if _, err := os.Stat(newPath); !os.IsNotExist(err) {
		t.Fatalf("expected cleared svg icon to be deleted")
	}
}
