#!/usr/bin/env bash
# Builds a portable Linux LibraryOS binary inside Docker (or Podman) and exports
# it directly to dist/libraryos.
#
# Usage:
#   ./building/build-linux-docker.sh          # Ubuntu 24.04 (GTK4 + WebKitGTK 6.0)
#   ./building/build-linux-docker.sh --gtk3   # Ubuntu 22.04 (GTK3 + WebKit2GTK 4.1)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

BASE_IMAGE="ubuntu:24.04"
GTK_VARIANT="gtk4"
OUT_DIR="${REPO_ROOT}/dist"

for arg in "$@"; do
  case "${arg}" in
    --gtk3)
      BASE_IMAGE="ubuntu:22.04"
      GTK_VARIANT="gtk3"
      ;;
    --gtk4)
      BASE_IMAGE="ubuntu:24.04"
      GTK_VARIANT="gtk4"
      ;;
    -h|--help)
      sed -n '2,7p' "${BASH_SOURCE[0]}"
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

mkdir -p "${OUT_DIR}"

echo "==> Building LibraryOS for Linux in ${ENGINE} (${BASE_IMAGE}, ${GTK_VARIANT})..."
DOCKER_BUILDKIT=1 "${ENGINE}" build \
  --file "${SCRIPT_DIR}/Dockerfile.linux" \
  --target export \
  --build-arg "BASE_IMAGE=${BASE_IMAGE}" \
  --build-arg "GTK_VARIANT=${GTK_VARIANT}" \
  --output "type=local,dest=${OUT_DIR}" \
  "${REPO_ROOT}"

echo "==> Done: ${OUT_DIR}/libraryos"
ls -lh "${OUT_DIR}/libraryos"
