#!/usr/bin/env bash
# Bump LibraryOS version across all build configs, docs, and Windows resources.
#
# Usage:
#   ./building/set-version.sh 1.0.0
#   ./building/set-version.sh --dry-run 1.0.0
#   ./building/set-version.sh --version-code 2 1.0.0
#   ./building/set-version.sh --skip-winres 1.0.0

set -euo pipefail

DRY_RUN=0
SKIP_WINRES=0
ANDROID_VERSION_CODE=""
NEW_VERSION=""

usage() {
  cat <<'EOF'
Usage: ./building/set-version.sh [options] <MAJOR.MINOR.PATCH>

Updates version strings in:
  - build/config.yml
  - frontend/package.json
  - Taskfile.yml (macOS CFBundleShortVersionString)
  - building/android/app/build.gradle (versionName + optional versionCode)
  - winres/winres.json (manifest + file/product versions) + rsrc_windows_*.syso
  - docs/building.md & docs/android.md

Options:
  --dry-run             Show what would change without modifying files
  --version-code <N>    Set Android versionCode explicitly (default: +1 if versionName changed)
  --skip-winres         Do not regenerate rsrc_windows_*.syso
  -h, --help            Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    --skip-winres)
      SKIP_WINRES=1
      shift
      ;;
    --version-code)
      [[ $# -ge 2 ]] || { echo "Error: --version-code requires a positive integer." >&2; exit 1; }
      ANDROID_VERSION_CODE="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "Error: unknown option '$1'" >&2
      usage >&2
      exit 1
      ;;
    *)
      if [[ -n "${NEW_VERSION}" ]]; then
        echo "Error: unexpected argument '$1'" >&2
        usage >&2
        exit 1
      fi
      NEW_VERSION="$1"
      shift
      ;;
  esac
done

if [[ ! "${NEW_VERSION}" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Error: version must match MAJOR.MINOR.PATCH (e.g. 1.0.0), got '${NEW_VERSION}'." >&2
  exit 1
fi

if [[ -n "${ANDROID_VERSION_CODE}" && ! "${ANDROID_VERSION_CODE}" =~ ^[1-9][0-9]*$ ]]; then
  echo "Error: --version-code must be a positive integer, got '${ANDROID_VERSION_CODE}'." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

python3 - "${NEW_VERSION}" "${DRY_RUN}" "${ANDROID_VERSION_CODE}" <<'PY'
import json
import pathlib
import re
import sys

ver = sys.argv[1]
ver4 = f"{ver}.0"
dry_run = sys.argv[2] == "1"
explicit_code = sys.argv[3]

def replace_regex(rel_path: str, pattern: str, repl, expected_count: int = 1):
    path = pathlib.Path(rel_path)
    text = path.read_text(encoding="utf-8")
    new_text, count = re.subn(pattern, repl, text, flags=re.MULTILINE)
    if count != expected_count:
        raise SystemExit(
            f"Error: expected {expected_count} match(es) for {pattern!r} in {rel_path}, found {count}."
        )
    if text != new_text:
        print(f"  update {rel_path}: -> {ver}")
        if not dry_run:
            path.write_text(new_text, encoding="utf-8")
    else:
        print(f"  unchanged {rel_path} (already {ver})")

# 1. build/config.yml (info.version)
replace_regex(
    "build/config.yml",
    r'(^  version:\s*")[^"]+(")',
    rf"\g<1>{ver}\2",
)

# 2. frontend/package.json
pkg_path = pathlib.Path("frontend/package.json")
pkg_text = pkg_path.read_text(encoding="utf-8")
pkg_new, count = re.subn(r'("version":\s*")[^"]+(")', rf"\g<1>{ver}\2", pkg_text, count=1)
if count != 1:
    raise SystemExit("Error: could not find top-level version in frontend/package.json")
if pkg_text != pkg_new:
    print(f"  update frontend/package.json: -> {ver}")
    if not dry_run:
        pkg_path.write_text(pkg_new, encoding="utf-8")
else:
    print(f"  unchanged frontend/package.json (already {ver})")

# 3. Taskfile.yml (macOS Info.plist CFBundleShortVersionString)
replace_regex(
    "Taskfile.yml",
    r'(<key>CFBundleShortVersionString</key><string>)[^<]+(</string>)',
    rf"\g<1>{ver}\2",
)

# 4. building/android/app/build.gradle (versionName + versionCode)
gradle_path = pathlib.Path("building/android/app/build.gradle")
gradle_text = gradle_path.read_text(encoding="utf-8")
m_name = re.search(r'(versionName\s*=\s*")([^"]+)(")', gradle_text)
m_code = re.search(r'(versionCode\s*=\s*)([0-9]+)', gradle_text)
if not m_name or not m_code:
    raise SystemExit("Error: could not find versionName/versionCode in building/android/app/build.gradle")
old_name = m_name.group(2)
old_code = int(m_code.group(2))
if explicit_code:
    new_code = int(explicit_code)
elif old_name != ver:
    new_code = old_code + 1
else:
    new_code = old_code
gradle_new = re.sub(r'(versionName\s*=\s*")[^"]+(")', rf"\g<1>{ver}\2", gradle_text, count=1)
gradle_new = re.sub(r'(versionCode\s*=\s*)[0-9]+', rf"\g<1>{new_code}", gradle_new, count=1)
if gradle_text != gradle_new:
    print(f"  update building/android/app/build.gradle: versionName {old_name} -> {ver}, versionCode {old_code} -> {new_code}")
    if not dry_run:
        gradle_path.write_text(gradle_new, encoding="utf-8")
else:
    print(f"  unchanged building/android/app/build.gradle (already {ver}, code {new_code})")

# 5. winres/winres.json (5 fields: 4-part Windows version + 3-part ProductVersion)
winres_path = pathlib.Path("winres/winres.json")
winres_data = json.loads(winres_path.read_text(encoding="utf-8"))
winres_data["RT_MANIFEST"]["#1"]["0409"]["identity"]["version"] = ver4
winres_data["RT_VERSION"]["#1"]["0000"]["fixed"]["file_version"] = ver4
winres_data["RT_VERSION"]["#1"]["0000"]["fixed"]["product_version"] = ver4
winres_info = winres_data["RT_VERSION"]["#1"]["0000"]["info"]["0409"]
winres_info["FileVersion"] = ver4
winres_info["ProductVersion"] = ver
winres_new = json.dumps(winres_data, indent=2) + "\n"
if winres_path.read_text(encoding="utf-8") != winres_new:
    print(f"  update winres/winres.json: -> {ver} ({ver4})")
    if not dry_run:
        winres_path.write_text(winres_new, encoding="utf-8")
else:
    print(f"  unchanged winres/winres.json (already {ver})")

# 6. Keep doc examples in sync
replace_regex(
    "docs/building.md",
    r'(<key>CFBundleShortVersionString</key><string>)[^<]+(</string>)',
    rf"\g<1>{ver}\2",
)
replace_regex(
    "docs/android.md",
    r'(versionName = ")[^"]+(")',
    rf"\g<1>{ver}\2",
)
PY

if [[ "${SKIP_WINRES}" -eq 0 ]]; then
  if [[ "${DRY_RUN}" -eq 1 ]]; then
    echo "  would run: go run github.com/tc-hib/go-winres@v0.3.3 make --in winres/winres.json --arch amd64,arm64"
  else
    command -v go >/dev/null 2>&1 || { echo "Error: 'go' is required to regenerate rsrc_windows_*.syso (or pass --skip-winres)." >&2; exit 1; }
    echo "==> Regenerating rsrc_windows_amd64.syso and rsrc_windows_arm64.syso..."
    go run github.com/tc-hib/go-winres@v0.3.3 make --in winres/winres.json --arch amd64,arm64
  fi
fi

if [[ "${DRY_RUN}" -eq 1 ]]; then
  echo "==> Dry run complete (no files modified)."
else
  echo "==> LibraryOS version updated to ${NEW_VERSION}."
fi
