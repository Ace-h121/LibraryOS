#!/usr/bin/env bash
# Cross-compiles a standalone Windows LibraryOS executable from Linux or macOS.
#
# Because Wails v3 on Windows talks to Win32/WebView2 through Go syscalls and
# LibraryOS uses pure-Go SQLite (modernc.org/sqlite), no CGo cross-compiler is
# required. Always test the resulting .exe on a real Windows machine before release.
#
# Usage:
#   ./building/build-windows-cross.sh              # Windows amd64 (default)
#   ./building/build-windows-cross.sh --arm64      # Windows arm64
#   ./building/build-windows-cross.sh --skip-frontend
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

ARCH="amd64"
SKIP_FRONTEND=0

for arg in "$@"; do
  case "${arg}" in
    --amd64) ARCH="amd64" ;;
    --arm64) ARCH="arm64" ;;
    --skip-frontend) SKIP_FRONTEND=1 ;;
    -h|--help)
      sed -n '2,11p' "${BASH_SOURCE[0]}"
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

OUT="dist/libraryos.exe"
if [[ "${ARCH}" == "arm64" ]]; then
  OUT="dist/libraryos-arm64.exe"
fi

# 2. Cross-compile with CGO_ENABLED=0 and `-H windowsgui` to hide the console window.
echo "==> Cross-compiling Windows ${ARCH} binary (${OUT})..."
GOOS=windows GOARCH="${ARCH}" CGO_ENABLED=0 \
  go build -tags production -ldflags="-H windowsgui -s -w" -o "${OUT}" .

echo "==> Done: ${REPO_ROOT}/${OUT}"
ls -lh "${REPO_ROOT}/${OUT}"
echo "Note: verify native dialogs, drag-and-drop, and external launching on Windows."
