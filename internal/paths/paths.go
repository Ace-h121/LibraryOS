// Package paths resolves OS-standard local data directories for LibraryOS.
package paths

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
)

// AppPaths holds the cross-platform local data directories for LibraryOS.
type AppPaths struct {
	Root   string
	DBPath string
	Covers string
	Books  string
	Avatar string
}

// Resolve computes and creates the OS-standard data directories for LibraryOS.
// If overrideRoot is non-empty, it is used directly (handy for tests and portable mode).
func Resolve(overrideRoot string) (AppPaths, error) {
	root := overrideRoot
	if root == "" {
		base, err := userDataRoot()
		if err != nil {
			return AppPaths{}, err
		}
		root = filepath.Join(base, "LibraryOS")
	}

	p := AppPaths{
		Root:   root,
		DBPath: filepath.Join(root, "library.db"),
		Covers: filepath.Join(root, "covers"),
		Books:  filepath.Join(root, "books"),
		Avatar: filepath.Join(root, "avatars"),
	}

	for _, dir := range []string{p.Root, p.Covers, p.Books, p.Avatar} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return AppPaths{}, fmt.Errorf("create dir %s: %w", dir, err)
		}
	}

	return p, nil
}

func userDataRoot() (string, error) {
	switch runtime.GOOS {
	case "linux":
		if xdg := os.Getenv("XDG_DATA_HOME"); xdg != "" {
			return xdg, nil
		}
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		return filepath.Join(home, ".local", "share"), nil
	case "android":
		// Wails v3 sets HOME to Android's private app files directory (getStoragePath).
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		return home, nil
	case "darwin", "windows":
		return os.UserConfigDir()
	default:
		return os.UserConfigDir()
	}
}
