#!/usr/bin/env bash
# Cross-compiles a standalone Windows LibraryOS executable inside Docker (or Podman)
# and exports it directly to dist/libraryos.exe (or dist/libraryos-arm64.exe).
#
# Reuses the shared `frontend` stage in building/Dockerfile.linux and skips the
# Ubuntu/GTK stage completely via `--target export-windows`.
#
# Usage:
#   ./building/build-windows-docker.sh           # Windows amd64 (default)
#   ./building/build-windows-docker.sh --arm64   # Windows arm64
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

ARCH="amd64"
OUT_DIR="${REPO_ROOT}/dist"

for arg in "$@"; do
  case "${arg}" in
    --amd64) ARCH="amd64" ;;
    --arm64) ARCH="arm64" ;;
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

ENGINE=""
if command -v docker >/dev/null 2>&1; then
  ENGINE="docker"
elif command -v podman >/dev/null 2>&1; then
  ENGINE="podman"
else
  echo "Error: docker or podman is required." >&2
  exit 1
fi

OUT_NAME="libraryos.exe"
if [[ "${ARCH}" == "arm64" ]]; then
  OUT_NAME="libraryos-arm64.exe"
fi

mkdir -p "${OUT_DIR}"

echo "==> Cross-compiling LibraryOS for Windows (${ARCH}) in ${ENGINE}..."
DOCKER_BUILDKIT=1 "${ENGINE}" build \
  --file "${SCRIPT_DIR}/Dockerfile.linux" \
  --target export-windows \
  --build-arg "WINDOWS_ARCH=${ARCH}" \
  --output "type=local,dest=${OUT_DIR}" \
  "${REPO_ROOT}"

echo "==> Done: ${OUT_DIR}/${OUT_NAME}"
ls -lh "${OUT_DIR}/${OUT_NAME}"
echo "Note: verify native dialogs, drag-and-drop, and external launching on Windows."
