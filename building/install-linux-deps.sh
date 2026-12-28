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
  echo "  ./building/build-linux.sh"
  exit 0
fi

MATCH=" ${OS_ID} ${OS_LIKE} "

run_cmd() {
  echo "==> $*"
  if [[ "${DRY_RUN}" -eq 0 ]]; then
    "$@"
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
  run_cmd ${SUDO} apt-get update
  run_cmd ${SUDO} apt-get install -y "${PKGS[@]}"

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
  run_cmd ${SUDO} dnf install -y "${PKGS[@]}"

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
  run_cmd ${SUDO} pacman -S --needed --noconfirm "${PKGS[@]}"

else
  echo "Unsupported Linux distro (${OS_ID:-unknown})." >&2
  echo "Install these dependencies manually:" >&2
  if [[ "${GTK_VARIANT}" == "gtk3" ]]; then
    echo "  GTK3, WebKit2GTK 4.1, libsoup3, GLib2, pkg-config, C compiler, xdg-utils" >&2
  else
    echo "  GTK4, WebKitGTK 6.0, libsoup3, GLib2, pkg-config, C compiler, xdg-utils" >&2
  fi
  exit 1
fi

if [[ "${DRY_RUN}" -eq 0 ]]; then
  echo "==> Linux dependencies installed successfully."
fi
