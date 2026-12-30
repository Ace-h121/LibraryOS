#!/usr/bin/env bash
# Installs Linux system dependencies for LibraryOS across the three major
# distro families: Debian/Ubuntu (apt), Fedora (dnf), and Arch Linux (pacman).
#
# Usage:
#   ./building/install-linux-deps.sh              # Full build deps (GTK4 + WebKitGTK 6.0)
#   ./building/install-linux-deps.sh --runtime    # Runtime libs only (to run a prebuilt binary)
#   ./building/install-linux-deps.sh --gtk3       # Use GTK3 + WebKit2GTK 4.1 for older distros
#   ./building/install-linux-deps.sh --dry-run    # Print the install command without running it
set -euo pipefail

MODE="dev"
GTK_VARIANT="gtk4"
DRY_RUN=0

for arg in "$@"; do
  case "${arg}" in
    --dev) MODE="dev" ;;
    --runtime) MODE="runtime" ;;
    --gtk3) GTK_VARIANT="gtk3" ;;
    --gtk4) GTK_VARIANT="gtk4" ;;
    --dry-run) DRY_RUN=1 ;;
    -h|--help)
      sed -n '2,9p' "${BASH_SOURCE[0]}"
      exit 0
      ;;
    *)
      echo "Unknown option: ${arg}" >&2
      exit 1
      ;;
  esac
done

# Use sudo when not already running as root.
SUDO=""
if [[ "${EUID}" -ne 0 ]]; then
  if command -v sudo >/dev/null 2>&1; then
    SUDO="sudo"
  else
    echo "Error: root privileges (or sudo) are required to install packages." >&2
    exit 1
  fi
fi

# Detect distro family from /etc/os-release (ID and ID_LIKE).
OS_ID=""
OS_LIKE=""
if [[ -f /etc/os-release ]]; then
  # shellcheck disable=SC1091
  source /etc/os-release
  OS_ID="${ID:-}"
  OS_LIKE="${ID_LIKE:-}"
fi

if [[ "${OS_ID}" == "nixos" ]]; then
  echo "Detected NixOS — use the included shell.nix instead of installing global packages:"
  echo "  nix-shell"
  echo "  nix-shell --run 'wails3 build'"
  exit 0
fi

MATCH=" ${OS_ID} ${OS_LIKE} "
MIN_NODE_MAJOR=22
MIN_NODE_MINOR=13
INSTALLED_PNPM_VIA_PKG=0
NEED_NODESOURCE_DEB=0
NEED_NODESOURCE_RPM=0

run_cmd() {
  echo "==> $*"
  if [[ "${DRY_RUN}" -eq 0 ]]; then
    "$@"
  fi
}

# LibraryOS's frontend deps (pdfjs-dist 5, vite 6) require Node.js >= 22.13.
has_compatible_node() {
  command -v node >/dev/null 2>&1 || return 1
  local ver major minor
  ver="$(node -v 2>/dev/null || true)"
  ver="${ver#v}"
  major="${ver%%.*}"
  minor="${ver#*.}"
  minor="${minor%%.*}"
  [[ "${major}" =~ ^[0-9]+$ && "${minor}" =~ ^[0-9]+$ ]] || return 1
  if (( major > MIN_NODE_MAJOR )); then
    return 0
  fi
  if (( major == MIN_NODE_MAJOR && minor >= MIN_NODE_MINOR )); then
    return 0
  fi
  return 1
}

run_nodesource_setup() {
  local url="$1"
  local preserve_env="$2"
  local sudo_args=()
  if [[ -n "${SUDO}" ]]; then
    sudo_args=("${SUDO}")
    if [[ "${preserve_env}" -eq 1 ]]; then
      sudo_args+=(-E)
    fi
  fi
  if [[ ${#sudo_args[@]} -gt 0 ]]; then
    echo "==> curl -fsSL ${url} | ${sudo_args[*]} bash -"
    if [[ "${DRY_RUN}" -eq 0 ]]; then
      curl -fsSL "${url}" | "${sudo_args[@]}" bash -
    fi
  else
    echo "==> curl -fsSL ${url} | bash -"
    if [[ "${DRY_RUN}" -eq 0 ]]; then
      curl -fsSL "${url}" | bash -
    fi
  fi
}

if [[ "${MATCH}" == *" debian "* || "${MATCH}" == *" ubuntu "* ]] || command -v apt-get >/dev/null 2>&1; then
  echo "Detected Debian/Ubuntu family (apt-get) — mode=${MODE}, stack=${GTK_VARIANT}"
  if [[ "${GTK_VARIANT}" == "gtk3" ]]; then
    if [[ "${MODE}" == "runtime" ]]; then
      PKGS=(libgtk-3-0 libwebkit2gtk-4.1-0 libsoup-3.0-0 libglib2.0-0 xdg-utils)
    else
      PKGS=(build-essential pkg-config libgtk-3-dev libwebkit2gtk-4.1-dev xdg-utils)
    fi
  else
    if [[ "${MODE}" == "runtime" ]]; then
      PKGS=(libgtk-4-1 libwebkitgtk-6.0-4 libsoup-3.0-0 libglib2.0-0 xdg-utils)
    else
      PKGS=(build-essential pkg-config libgtk-4-dev libwebkitgtk-6.0-dev xdg-utils)
    fi
  fi
  # GStreamer plugins enable MP3/M4A/M4B audiobook playback inside WebKitGTK.
  PKGS+=(gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-libav)
  # Ensure Node.js 22.13+ (required by pdfjs-dist 5 / vite 6) and npm exist.
  # Distro apt packages are often Node 18/20, so use NodeSource 22.x when missing or too old.
  if [[ "${MODE}" == "dev" ]]; then
    if ! has_compatible_node; then
      PKGS+=(ca-certificates curl gnupg)
      NEED_NODESOURCE_DEB=1
    elif ! command -v pnpm >/dev/null 2>&1 && ! command -v npm >/dev/null 2>&1; then
      PKGS+=(npm)
    fi
  fi
  run_cmd ${SUDO} apt-get update
  run_cmd ${SUDO} apt-get install -y "${PKGS[@]}"
  if [[ "${NEED_NODESOURCE_DEB}" -eq 1 ]]; then
    echo "==> Ensuring Node.js 22.x (current: $(node -v 2>/dev/null || echo 'missing'))"
    # Distro npm conflicts with NodeSource's nodejs package (which bundles npm).
    if command -v dpkg >/dev/null 2>&1 && dpkg -s npm >/dev/null 2>&1; then
      run_cmd ${SUDO} apt-get remove -y npm
    fi
    run_nodesource_setup "https://deb.nodesource.com/setup_22.x" 1
    run_cmd ${SUDO} apt-get install -y nodejs
  fi

elif [[ "${MATCH}" == *" fedora "* || "${MATCH}" == *" rhel "* ]] || command -v dnf >/dev/null 2>&1; then
  echo "Detected Fedora/RHEL family (dnf) — mode=${MODE}, stack=${GTK_VARIANT}"
  if [[ "${GTK_VARIANT}" == "gtk3" ]]; then
    if [[ "${MODE}" == "runtime" ]]; then
      PKGS=(gtk3 webkit2gtk4.1 libsoup3 glib2 xdg-utils)
    else
      PKGS=(gcc pkgconf-pkg-config gtk3-devel webkit2gtk4.1-devel xdg-utils)
    fi
  else
    if [[ "${MODE}" == "runtime" ]]; then
      PKGS=(gtk4 webkitgtk6.0 libsoup3 glib2 xdg-utils)
    else
      PKGS=(gcc pkgconf-pkg-config gtk4-devel webkitgtk6.0-devel xdg-utils)
    fi
  fi
  # GStreamer plugins enable audiobook playback inside WebKitGTK.
  # Note: gstreamer1-libav requires RPM Fusion, so only stock Fedora packages are required here.
  PKGS+=(gstreamer1-plugins-base gstreamer1-plugins-good gstreamer1-plugins-bad-free)
  # Ensure Node.js 22.13+ (required by pdfjs-dist 5 / vite 6) and npm exist.
  if [[ "${MODE}" == "dev" ]]; then
    if ! has_compatible_node; then
      PKGS+=(ca-certificates curl)
      NEED_NODESOURCE_RPM=1
    elif ! command -v pnpm >/dev/null 2>&1 && ! command -v npm >/dev/null 2>&1; then
      PKGS+=(npm)
    fi
  fi
  run_cmd ${SUDO} dnf install -y "${PKGS[@]}"
  if [[ "${NEED_NODESOURCE_RPM}" -eq 1 ]]; then
    echo "==> Ensuring Node.js 22.x (current: $(node -v 2>/dev/null || echo 'missing'))"
    run_nodesource_setup "https://rpm.nodesource.com/setup_22.x" 0
    run_cmd ${SUDO} dnf install -y nodejs
  fi
  echo "Tip: for full AAC (.m4a/.m4b) audiobook decoding on Fedora, enable RPM Fusion and install gstreamer1-libav."

elif [[ "${MATCH}" == *" arch "* ]] || command -v pacman >/dev/null 2>&1; then
  echo "Detected Arch Linux family (pacman) — mode=${MODE}, stack=${GTK_VARIANT}"
  if [[ "${GTK_VARIANT}" == "gtk3" ]]; then
    if [[ "${MODE}" == "runtime" ]]; then
      PKGS=(gtk3 webkit2gtk-4.1 libsoup3 glib2 xdg-utils)
    else
      PKGS=(base-devel pkgconf gtk3 webkit2gtk-4.1 xdg-utils)
    fi
  else
    if [[ "${MODE}" == "runtime" ]]; then
      PKGS=(gtk4 webkitgtk-6.0 libsoup3 glib2 xdg-utils)
    else
      PKGS=(base-devel pkgconf gtk4 webkitgtk-6.0 xdg-utils)
    fi
  fi
  # GStreamer plugins enable MP3/M4A/M4B audiobook playback inside WebKitGTK.
  PKGS+=(gst-plugins-base gst-plugins-good gst-plugins-bad gst-libav)
  # Arch ships rolling Node.js (22+) and pnpm directly in the official repositories.
  if [[ "${MODE}" == "dev" ]]; then
    if ! has_compatible_node; then
      PKGS+=(nodejs)
    fi
    if ! command -v pnpm >/dev/null 2>&1; then
      PKGS+=(pnpm)
      INSTALLED_PNPM_VIA_PKG=1
    fi
  fi
  run_cmd ${SUDO} pacman -S --needed --noconfirm "${PKGS[@]}"

else
  echo "Unsupported Linux distro (${OS_ID:-unknown})." >&2
  echo "Install these dependencies manually:" >&2
  if [[ "${GTK_VARIANT}" == "gtk3" ]]; then
    echo "  GTK3, WebKit2GTK 4.1, libsoup3, GLib2, GStreamer (base/good/bad/libav), pkg-config, C compiler, xdg-utils, Node.js 22.13+, pnpm" >&2
  else
    echo "  GTK4, WebKitGTK 6.0, libsoup3, GLib2, GStreamer (base/good/bad/libav), pkg-config, C compiler, xdg-utils, Node.js 22.13+, pnpm" >&2
  fi
  exit 1
fi

# On distros that don't package pnpm natively (Debian/Ubuntu, Fedora), install it
# globally via npm. Skip sudo when npm's global prefix is user-writable (e.g. nvm/fnm).
if [[ "${MODE}" == "dev" && "${INSTALLED_PNPM_VIA_PKG}" -eq 0 ]] && ! command -v pnpm >/dev/null 2>&1; then
  if command -v npm >/dev/null 2>&1; then
    NPM_PREFIX="$(npm config get prefix 2>/dev/null || true)"
    if [[ -n "${NPM_PREFIX}" && -w "${NPM_PREFIX}" ]]; then
      run_cmd npm install -g pnpm
    else
      run_cmd ${SUDO} npm install -g pnpm
    fi
  elif [[ "${DRY_RUN}" -eq 1 ]]; then
    run_cmd ${SUDO} npm install -g pnpm
  else
    echo "Error: npm is not available, so pnpm could not be installed automatically." >&2
    echo "Install pnpm manually: https://pnpm.io/installation" >&2
    exit 1
  fi
fi

if [[ "${DRY_RUN}" -eq 0 ]]; then
  echo "==> Linux dependencies installed successfully."
fi
