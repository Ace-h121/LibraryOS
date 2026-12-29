package metadata

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestDetectFormatAudio(t *testing.T) {
	cases := []struct {
		path       string
		wantFormat string
		wantMime   string
	}{
		{"book.mp3", "mp3", "audio/mpeg"},
		{"BOOK.MP3", "mp3", "audio/mpeg"},
		{"book.m4a", "m4a", "audio/mp4"},
		{"book.m4b", "m4b", "audio/mp4"},
		{"/tmp/audio/My_Book.M4B", "m4b", "audio/mp4"},
	}

	for _, tc := range cases {
		gotFmt, gotMime := DetectFormat(tc.path)
		if gotFmt != tc.wantFormat || gotMime != tc.wantMime {
			t.Errorf("DetectFormat(%q) = (%q, %q), want (%q, %q)", tc.path, gotFmt, gotMime, tc.wantFormat, tc.wantMime)
		}
	}

	builtin := BuiltinFormats()
	supported := SupportedFormats()
	pattern := SupportedFileFilterPattern()
	for _, fmt := range []string{"mp3", "m4a", "m4b"} {
		if !slices.Contains(builtin, fmt) {
			t.Errorf("expected %q in BuiltinFormats(): %v", fmt, builtin)
		}
		if !slices.Contains(supported, fmt) {
			t.Errorf("expected %q in SupportedFormats(): %v", fmt, supported)
		}
		if !strings.Contains(pattern, "*."+fmt) {
			t.Errorf("expected *.%s in SupportedFileFilterPattern(): %q", fmt, pattern)
		}
	}
}

func TestExtractAudioInvalidFileFallsBack(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "My_Audiobook.mp3")
	if err := os.WriteFile(path, []byte("not-a-valid-audio-file"), 0o644); err != nil {
		t.Fatal(err)
	}

	got := Extract(path)
	if got.Format != "mp3" || got.MimeType != "audio/mpeg" {
		t.Fatalf("unexpected format/mime: %q / %q", got.Format, got.MimeType)
	}
	if got.Title != "My Audiobook" {
		t.Fatalf("expected filename fallback title %q, got %q", "My Audiobook", got.Title)
	}
}
