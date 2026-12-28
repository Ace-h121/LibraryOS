#!/usr/bin/env bash
# Builds a standalone production LibraryOS binary and .app bundle for macOS.
# Must be run on macOS with Xcode Command Line Tools installed.
#
# Usage:
#   ./building/build-macos.sh              # Native host architecture
#   ./building/build-macos.sh --arm64      # Apple Silicon only
#   ./building/build-macos.sh --amd64      # Intel only
#   ./building/build-macos.sh --universal  # Fat binary (arm64 + amd64 via lipo)
#   ./building/build-macos.sh --skip-frontend
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "Error: build-macos.sh must be run on macOS (found $(uname -s))." >&2
  exit 1
fi

ARCH="$(uname -m)"
if [[ "${ARCH}" == "x86_64" ]]; then
  TARGET="amd64"
else
  TARGET="arm64"
fi
SKIP_FRONTEND=0

for arg in "$@"; do
  case "${arg}" in
    --arm64) TARGET="arm64" ;;
    --amd64) TARGET="amd64" ;;
    --universal) TARGET="universal" ;;
    --skip-frontend) SKIP_FRONTEND=1 ;;
    -h|--help)
      sed -n '2,10p' "${BASH_SOURCE[0]}"
      exit 0
      ;;
    *)
      echo "Unknown option: ${arg}" >&2
      exit 1
      ;;
  esac
done

mkdir -p dist

# 1. Build the embedded React/Vite frontend bundle.
if [[ "${SKIP_FRONTEND}" -eq 0 ]]; then
  echo "==> Building frontend bundle..."
  (
    cd frontend
    if [[ -f pnpm-lock.yaml ]]; then
      pnpm install --frozen-lockfile
    else
      pnpm install
    fi
    pnpm run build
  )
fi

# 2. Compile target binary (or both arches + lipo for universal).
if [[ "${TARGET}" == "universal" ]]; then
  echo "==> Building macOS arm64 binary..."
  CGO_ENABLED=1 GOARCH=arm64 go build -tags production -ldflags="-s -w" -o dist/libraryos-arm64 .
  echo "==> Building macOS amd64 binary..."
  CGO_ENABLED=1 GOARCH=amd64 go build -tags production -ldflags="-s -w" -o dist/libraryos-amd64 .
  echo "==> Combining universal binary with lipo..."
  lipo -create -output dist/libraryos dist/libraryos-arm64 dist/libraryos-amd64
else
  echo "==> Building macOS ${TARGET} binary..."
  CGO_ENABLED=1 GOARCH="${TARGET}" go build -tags production -ldflags="-s -w" -o dist/libraryos .
fi

# 3. Wrap into a clickable LibraryOS.app bundle.
APP_DIR="dist/LibraryOS.app"
rm -rf "${APP_DIR}"
mkdir -p "${APP_DIR}/Contents/MacOS"
cp dist/libraryos "${APP_DIR}/Contents/MacOS/LibraryOS"
chmod +x "${APP_DIR}/Contents/MacOS/LibraryOS"

cat > "${APP_DIR}/Contents/Info.plist" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>LibraryOS</string>
  <key>CFBundleIdentifier</key><string>dev.libraryos.app</string>
  <key>CFBundleName</key><string>LibraryOS</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
EOF

echo "==> Done: ${REPO_ROOT}/${APP_DIR}"
ls -lh "${REPO_ROOT}/dist/libraryos"
