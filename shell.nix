{ pkgs ? import <nixpkgs> {} }:

pkgs.mkShell {
  name = "libraryos-dev";

  packages = with pkgs; [
    go
    nodejs_22
    pnpm
    pkg-config
    gtk4
    webkitgtk_6_0
    glib
    libsoup_3
    librsvg
    gst_all_1.gstreamer
    gst_all_1.gst-plugins-base
    gst_all_1.gst-plugins-good
    gst_all_1.gst-plugins-bad
    gst_all_1.gst-libav
    pipewire
    gsettings-desktop-schemas
    wrapGAppsHook4
  ];

  shellHook = ''
    export PATH="$HOME/go/bin:$PATH"
    export GST_PLUGIN_SYSTEM_PATH_1_0="${pkgs.lib.makeSearchPath "lib/gstreamer-1.0" [
      pkgs.pipewire
      pkgs.gst_all_1.gstreamer
      pkgs.gst_all_1.gst-plugins-base
      pkgs.gst_all_1.gst-plugins-good
      pkgs.gst_all_1.gst-plugins-bad
      pkgs.gst_all_1.gst-libav
    ]}:''${GST_PLUGIN_SYSTEM_PATH_1_0:-}"
    export PKG_CONFIG_PATH="${pkgs.lib.makeSearchPath "lib/pkgconfig" [
      pkgs.gtk4.dev
      pkgs.webkitgtk_6_0.dev
      pkgs.glib.dev
      pkgs.libsoup_3.dev
    ]}:''${PKG_CONFIG_PATH:-}"
    export XDG_DATA_DIRS="${pkgs.gsettings-desktop-schemas}/share/gsettings-schemas/${pkgs.gsettings-desktop-schemas.name}:${pkgs.gtk4}/share/gsettings-schemas/${pkgs.gtk4.name}:''${XDG_DATA_DIRS:-}"

    if ! command -v wails3 >/dev/null 2>&1; then
      echo "Tip: install Wails v3 CLI with:"
      echo "  go install github.com/wailsapp/wails/v3/cmd/wails3@latest"
    fi
    echo "LibraryOS dev shell ready (Go $(go version | awk '{print $3}'), Node $(node -v), pnpm $(pnpm -v))"
  '';
}
