{ pkgs ? import <nixpkgs> { config.android_sdk.accept_license = true; config.allowUnfree = true; } }:

let
  androidComposition = pkgs.androidenv.composeAndroidPackages {
    platformVersions = [ "36" ];
    buildToolsVersions = [ "36.0.0" ];
    includeNDK = true;
    ndkVersions = [ "26.3.11579264" ];
    includeEmulator = false;
    includeSystemImages = false;
  };
  androidSdk = androidComposition.androidsdk;
in
pkgs.mkShell {
  name = "libraryos-android";

  packages = with pkgs; [
    go
    nodejs_22
    pnpm
    jdk21
    gradle_9
    androidSdk
  ];

  ANDROID_HOME = "${androidSdk}/libexec/android-sdk";
  ANDROID_SDK_ROOT = "${androidSdk}/libexec/android-sdk";
  ANDROID_NDK_HOME = "${androidSdk}/libexec/android-sdk/ndk/26.3.11579264";
  JAVA_HOME = "${pkgs.jdk21}";

  shellHook = ''
    echo "LibraryOS Android shell ready:"
    echo "  ANDROID_HOME=$ANDROID_HOME"
    echo "  ANDROID_NDK_HOME=$ANDROID_NDK_HOME"
    echo "  Build with: ./building/build-android.sh"
  '';
}
