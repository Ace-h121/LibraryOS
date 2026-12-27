package library

import (
	"os"
	"path/filepath"
	"testing"

	"libraryos/internal/db"
	"libraryos/internal/paths"
)

func TestHybridImportAndDedupe(t *testing.T) {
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

	srcDir := filepath.Join(root, "src")
	_ = os.MkdirAll(srcDir, 0o755)
	bookA := filepath.Join(srcDir, "alpha.md")
	bookB := filepath.Join(srcDir, "beta.txt")
	_ = os.WriteFile(bookA, []byte("# Alpha Book\nHello"), 0o644)
	_ = os.WriteFile(bookB, []byte("Beta plain text content"), 0o644)

	svc := NewService(conn, appPaths, DialogHooks{})

	// 1. Reference in-place import should keep original path and not copy into books/.
	resRef, err := svc.ImportFiles([]string{bookA}, false)
	if err != nil || resRef.Added != 1 {
		t.Fatalf("expected 1 referenced add, got %+v (err=%v)", resRef, err)
	}
	itA, err := svc.GetItem(resRef.ItemIDs[0])
	if err != nil {
		t.Fatal(err)
	}
	if itA.StorageMode != db.StorageReference || itA.FilePath != bookA {
		t.Fatalf("unexpected reference item: %+v", itA)
	}

	// Re-importing the same file should skip as a duplicate.
	dupRes, err := svc.ImportFiles([]string{bookA}, false)
	if err != nil || dupRes.Skipped != 1 || dupRes.Added != 0 {
		t.Fatalf("expected duplicate skip, got %+v (err=%v)", dupRes, err)
	}

	// 2. Managed copy import should copy into appPaths.Books.
	resCopy, err := svc.ImportFiles([]string{bookB}, true)
	if err != nil || resCopy.Added != 1 {
		t.Fatalf("expected 1 managed add, got %+v (err=%v)", resCopy, err)
	}
	itB, err := svc.GetItem(resCopy.ItemIDs[0])
	if err != nil {
		t.Fatal(err)
	}
	if itB.StorageMode != db.StorageManaged {
		t.Fatalf("expected managed mode, got %s", itB.StorageMode)
	}
	if filepath.Dir(itB.FilePath) != appPaths.Books {
		t.Fatalf("expected file copied into %s, got %s", appPaths.Books, itB.FilePath)
	}

	// Removing source file marks reference item missing, but managed copy stays present.
	_ = os.Remove(bookA)
	_ = os.Remove(bookB)
	missing, err := ReconcileMissing(conn)
	if err != nil || missing != 1 {
		t.Fatalf("expected 1 missing item, got %d (err=%v)", missing, err)
	}
}
