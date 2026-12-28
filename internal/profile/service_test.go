package profile

import (
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"libraryos/internal/db"
	"libraryos/internal/library"
	"libraryos/internal/paths"
)

func TestReviewValidationAndBackupRoundTrip(t *testing.T) {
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

	bookPath := filepath.Join(root, "story.md")
	_ = os.WriteFile(bookPath, []byte("# Story\nOnce upon a time."), 0o644)

	libSvc := library.NewService(conn, appPaths, library.DialogHooks{})
	imp, err := libSvc.ImportFiles([]string{bookPath}, false)
	if err != nil || imp.Added != 1 {
		t.Fatalf("import failed: %+v %v", imp, err)
	}
	itemID := imp.ItemIDs[0]

	profSvc := NewService(conn, appPaths, DialogHooks{})

	// Invalid half-star step must fail.
	badRating := 3.3
	if err := profSvc.SaveReview(ReviewInput{ItemID: itemID, Rating: &badRating}); err == nil {
		t.Fatal("expected error for non-half-star rating")
	}

	// Over-length review must fail.
	if err := profSvc.SaveReview(ReviewInput{ItemID: itemID, ReviewText: strings.Repeat("a", MaxReviewLength+1)}); err == nil {
		t.Fatal("expected error for review exceeding MaxReviewLength")
	}

	// Nonexistent item must return sql.ErrNoRows.
	if err := profSvc.SaveReview(ReviewInput{ItemID: "does-not-exist", ReviewText: "ok"}); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("expected sql.ErrNoRows for missing item, got %v", err)
	}

	// Valid rating + review + finished status succeeds.
	goodRating := 4.5
	if err := profSvc.SaveReview(ReviewInput{
		ItemID:     itemID,
		Rating:     &goodRating,
		ReviewText: "Crisp and memorable.",
		Status:     db.StatusFinished,
	}); err != nil {
		t.Fatalf("SaveReview failed: %v", err)
	}

	stats, err := profSvc.GetStats()
	if err != nil {
		t.Fatal(err)
	}
	if stats.FinishedCount != 1 || stats.AverageRating != 4.5 {
		t.Fatalf("unexpected stats: %+v", stats)
	}

	// Export backup JSON, clear review, then re-import and confirm restoration.
	backupPath := filepath.Join(root, "backup.json")
	if err := profSvc.ExportBackupJSON(backupPath); err != nil {
		t.Fatalf("export backup failed: %v", err)
	}
	if err := profSvc.SaveReview(ReviewInput{
		ItemID:     itemID,
		Rating:     nil,
		ReviewText: "",
		Status:     db.StatusUnstarted,
	}); err != nil {
		t.Fatal(err)
	}
	matched, err := profSvc.ImportBackupJSON(backupPath)
	if err != nil || matched != 1 {
		t.Fatalf("expected 1 matched backup record, got %d (err=%v)", matched, err)
	}
	restored, err := libSvc.GetItem(itemID)
	if err != nil {
		t.Fatal(err)
	}
	if restored.Rating == nil || *restored.Rating != 4.5 || restored.ReviewText != "Crisp and memorable." {
		t.Fatalf("backup did not restore review/rating: %+v", restored)
	}
}
