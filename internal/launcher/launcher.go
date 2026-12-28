// Package launcher opens files externally using custom overrides or the OS default handler.
package launcher

import (
	"fmt"
	"os/exec"
	"runtime"
	"strings"
)

// OpenExternal launches a file using customApp (if provided) or the OS default handler.
// Arguments are always passed directly without shell interpolation.
func OpenExternal(filePath, customApp string) error {
	if strings.TrimSpace(filePath) == "" {
		return fmt.Errorf("empty file path")
	}

	if customApp = strings.TrimSpace(customApp); customApp != "" {
		cmd := exec.Command(customApp, filePath)
		return cmd.Start()
	}

	switch runtime.GOOS {
	case "linux":
		return exec.Command("xdg-open", filePath).Start()
	case "darwin":
		return exec.Command("open", filePath).Start()
	case "windows":
		return exec.Command("rundll32", "url.dll,FileProtocolHandler", filePath).Start()
	case "android":
		return fmt.Errorf("opening files externally on Android requires an ACTION_VIEW Intent (not yet wired up)")
	default:
		return fmt.Errorf("unsupported OS: %s", runtime.GOOS)
	}
}
