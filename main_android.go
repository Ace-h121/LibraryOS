//go:build android

package main

import "github.com/wailsapp/wails/v3/pkg/application"

func init() {
	// Wails v3 compiles Android apps with -buildmode=c-shared, so main() is not
	// invoked automatically by the OS loader; register it explicitly here.
	application.RegisterAndroidMain(main)
}
