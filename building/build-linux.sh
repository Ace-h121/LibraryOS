#!/usr/bin/env bash
# Builds a standalone production LibraryOS binary for Linux (dist/libraryos).
#
# Usage:
#   ./building/build-linux.sh          # GTK4 + WebKitGTK 6.0 (default)
#   ./building/build-linux.sh --gtk3   # GTK3 + WebKit2GTK 4.1 fallback for older distros
#   ./building/build-linux.sh --skip-frontend
set -euo pipefail

# Always run from the repository root regardless of where the script is invoked.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

TAGS="production"
SKIP_FRONTEND=0

for arg in "$@"; do
  case "${arg}" in
    --gtk3)
      TAGS="production gtk3"
      ;;
    --skip-frontend)
      SKIP_FRONTEND=1
      ;;
    -h|--help)
      sed -n '2,8p' "${BASH_SOURCE[0]}"
      exit 0
      ;;
    *)
      echo "Unknown option: ${arg}" >&2
      exit 1
      ;;
  esac
done

mkdir -p dist

# 1. Build the React/Vite bundle embedded by main.go (//go:embed all:frontend/dist).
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

BUILD_CMD="go build -tags \"${TAGS}\" -ldflags=\"-s -w\" -o dist/libraryos ."

# 2. If running on NixOS outside nix-shell (no pkg-config on PATH), automatically
#    enter shell.nix so GTK4/WebKitGTK headers are available.
echo "==> Building Linux binary (tags: ${TAGS})..."
if ! command -v pkg-config >/dev/null 2>&1 && command -v nix-shell >/dev/null 2>&1 && [[ -f shell.nix ]]; then
  nix-shell --run "${BUILD_CMD}"
else
  eval "${BUILD_CMD}"
fi

echo "==> Done: ${REPO_ROOT}/dist/libraryos"
ls -lh "${REPO_ROOT}/dist/libraryos"
