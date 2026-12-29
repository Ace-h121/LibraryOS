#!/usr/bin/env bash
# Builds an Android APK for LibraryOS using Wails v3's native Android target.
#
# Prerequisites:
#   - Go 1.26+, Node.js 22.13+, pnpm
#   - JDK 21 (JAVA_HOME)
#   - Android SDK (ANDROID_HOME or ~/Android/Sdk) + Android NDK (ANDROID_NDK_HOME or $ANDROID_HOME/ndk/*)
#
# On NixOS, run inside building/shell-android.nix:
#   nix-shell building/shell-android.nix --run ./building/build-android.sh
#
# Usage:
#   ./building/build-android.sh                  # arm64 debug APK (most physical phones)
#   ./building/build-android.sh --amd64          # x86_64 debug APK (desktop emulators)
#   ./building/build-android.sh --fat            # arm64 + x86_64 universal APK
#   ./building/build-android.sh --release        # release APK (uses ANDROID_KEYSTORE_FILE if set)
#   ./building/build-android.sh --skip-frontend
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ANDROID_DIR="${SCRIPT_DIR}/android"
OUT_DIR="${REPO_ROOT}/dist"
MIN_SDK="21"

ARCH_MODE="arm64"
BUILD_TYPE="debug"
SKIP_FRONTEND=0

for arg in "$@"; do
  case "${arg}" in
    --arm64) ARCH_MODE="arm64" ;;
    --amd64|--x86_64) ARCH_MODE="amd64" ;;
    --fat) ARCH_MODE="fat" ;;
    --release) BUILD_TYPE="release" ;;
    --debug) BUILD_TYPE="debug" ;;
    --skip-frontend) SKIP_FRONTEND=1 ;;
    -h|--help)
      sed -n '2,17p' "${BASH_SOURCE[0]}"
      exit 0
      ;;
    *)
      echo "Unknown option: ${arg}" >&2
      exit 1
      ;;
  esac
done

cd "${REPO_ROOT}"

# Locate Android SDK & NDK.
SDK_ROOT="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-${HOME}/Android/Sdk}}"
NDK_ROOT="${ANDROID_NDK_HOME:-${ANDROID_NDK_ROOT:-}}"
if [[ -z "${NDK_ROOT}" && -d "${SDK_ROOT}/ndk" ]]; then
  NDK_ROOT="$(find "${SDK_ROOT}/ndk" -maxdepth 1 -mindepth 1 -type d | sort -V | tail -n 1 || true)"
fi
if [[ -z "${NDK_ROOT}" || ! -d "${NDK_ROOT}" ]]; then
  echo "Error: Android NDK not found." >&2
  echo "Set ANDROID_NDK_HOME, install it via sdkmanager 'ndk;26.3.11579264', or on NixOS use:" >&2
  echo "  nix-shell building/shell-android.nix --run ./building/build-android.sh" >&2
  exit 1
fi

case "$(uname -s)" in
  Linux)  HOST_TAG="linux-x86_64" ;;
  Darwin) HOST_TAG="darwin-x86_64" ;;
  *)
    echo "Unsupported host OS: $(uname -s)" >&2
    exit 1
    ;;
esac

TOOLCHAIN="${NDK_ROOT}/toolchains/llvm/prebuilt/${HOST_TAG}"
if [[ ! -d "${TOOLCHAIN}/bin" ]]; then
  echo "Error: NDK LLVM toolchain not found at ${TOOLCHAIN}/bin" >&2
  exit 1
fi

# 1. Regenerate Wails v3 TS bindings & build the embedded React/Vite bundle.
if [[ "${SKIP_FRONTEND}" -eq 0 ]]; then
  WAILS_BIN="$(command -v wails3 || ([[ -x "${HOME}/go/bin/wails3" ]] && echo "${HOME}/go/bin/wails3") || true)"
  if [[ -n "${WAILS_BIN}" ]]; then
    echo "==> Generating Wails v3 TypeScript bindings..."
    "${WAILS_BIN}" generate bindings -ts -clean=true -d frontend/bindings
  else
    echo "Warning: wails3 CLI not found; reusing committed frontend/bindings/." >&2
  fi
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

# 2. Compile Go + Wails v3 as libwails.so for each requested ABI.
compile_abi() {
  local arch="$1"
  local cc cxx goarch jni_dir
  case "${arch}" in
    arm64)
      cc="${TOOLCHAIN}/bin/aarch64-linux-android${MIN_SDK}-clang"
      cxx="${TOOLCHAIN}/bin/aarch64-linux-android${MIN_SDK}-clang++"
      goarch="arm64"
      jni_dir="arm64-v8a"
      ;;
    amd64)
      cc="${TOOLCHAIN}/bin/x86_64-linux-android${MIN_SDK}-clang"
      cxx="${TOOLCHAIN}/bin/x86_64-linux-android${MIN_SDK}-clang++"
      goarch="amd64"
      jni_dir="x86_64"
      ;;
    *)
      echo "Unsupported arch: ${arch}" >&2
      exit 1
      ;;
  esac

  local out_so="${ANDROID_DIR}/app/src/main/jniLibs/${jni_dir}/libwails.so"
  mkdir -p "$(dirname "${out_so}")"

  local tags="android,debug"
  local extra_flags=(-gcflags='all=-l')
  if [[ "${BUILD_TYPE}" == "release" ]]; then
    tags="production,android"
    extra_flags=(-trimpath -buildvcs=false -ldflags='-s -w')
  fi

  echo "==> Compiling libwails.so for ${jni_dir} (${BUILD_TYPE})..."
  CC="${cc}" CXX="${cxx}" CGO_ENABLED=1 GOOS=android GOARCH="${goarch}" \
    go build -buildmode=c-shared -tags "${tags}" "${extra_flags[@]}" -o "${out_so}" .
}

rm -rf "${ANDROID_DIR}/app/src/main/jniLibs"
case "${ARCH_MODE}" in
  arm64) compile_abi arm64 ;;
  amd64) compile_abi amd64 ;;
  fat)
    compile_abi arm64
    compile_abi amd64
    ;;
esac

# 3. Assemble the APK via Gradle (AGP 9.0.1 requires Gradle >= 9.1.0).
export ANDROID_HOME="${SDK_ROOT}"
export ANDROID_SDK_ROOT="${SDK_ROOT}"
GRADLE_TASK="assembleDebug"
APK_SRC="${ANDROID_DIR}/app/build/outputs/apk/debug/app-debug.apk"
if [[ "${BUILD_TYPE}" == "release" ]]; then
  GRADLE_TASK="assembleRelease"
  APK_SRC="${ANDROID_DIR}/app/build/outputs/apk/release/app-release.apk"
fi

# Prefer system gradle only when it is >= 9.1; otherwise use the bundled wrapper (9.2.1).
USE_SYSTEM_GRADLE=0
if command -v gradle >/dev/null 2>&1; then
  GVER="$(gradle --version 2>/dev/null | awk '/^Gradle /{print $2; exit}' || true)"
  GMAJOR="${GVER%%.*}"
  GMINOR="${GVER#*.}"; GMINOR="${GMINOR%%.*}"
  if [[ "${GMAJOR}" =~ ^[0-9]+$ && "${GMINOR}" =~ ^[0-9]+$ ]]; then
    if (( GMAJOR > 9 || (GMAJOR == 9 && GMINOR >= 1) )); then
      USE_SYSTEM_GRADLE=1
    fi
  fi
fi

echo "==> Running Gradle (${GRADLE_TASK})..."
(
  cd "${ANDROID_DIR}"
  if [[ "${USE_SYSTEM_GRADLE}" -eq 1 ]]; then
    gradle "${GRADLE_TASK}"
  else
    ./gradlew "${GRADLE_TASK}"
  fi
)

mkdir -p "${OUT_DIR}"
OUT_APK="${OUT_DIR}/libraryos.apk"
if [[ "${BUILD_TYPE}" == "debug" ]]; then
  OUT_APK="${OUT_DIR}/libraryos-debug.apk"
fi
cp "${APK_SRC}" "${OUT_APK}"

echo "==> Done: ${OUT_APK}"
ls -lh "${OUT_APK}"
