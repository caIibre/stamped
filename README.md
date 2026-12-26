# Stamped

**Synced lyrics stamped to your wallpaper.**

## Installation

### Windows (ready to use)

1. Download the latest release from [github.com/caIibre/stamped/releases/latest](https://github.com/caIibre/stamped/releases/latest).
2. Run `stamped.exe`.
3. If the app does not open, install the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) and run it again.
4. Play a song in Spotify, Apple Music, or Liner. Stamped shows the lyrics on your desktop and wallpaper.

To try Stamped without a music player:

```bash
stamped.exe --demo
```

### Build from source

You need [Rust](https://rustup.rs) (1.80 or newer).

```bash
git clone https://github.com/caIibre/stamped.git
cd stamped
cargo build --release
target/release/stamped.exe
```

The debug build runs with `cargo run -- --demo`.

## Specs

### Minimum specs

| Part | Minimum |
| --- | --- |
| OS | Windows 10 64-bit (version 1903 or newer), or Windows 11 |
| Runtime | Microsoft Edge WebView2 Runtime |
| CPU | Dual-core, 2.0 GHz |
| Memory | 4 GB RAM |
| Storage | 150 MB free space |
| Display | 1280 × 720 |
| Graphics | DirectX 11 capable integrated GPU |

### Recommended (maximum) specs

| Part | Recommended |
| --- | --- |
| OS | Windows 11 64-bit |
| Runtime | Latest Microsoft Edge WebView2 Runtime |
| CPU | Quad-core, 2.5 GHz or faster |
| Memory | 8 GB RAM (16 GB for many monitors or 4K) |
| Storage | 500 MB free space (SSD) |
| Display | 1920 × 1080 up to 4K (3840 × 2160), one or more monitors |
| Graphics | Dedicated GPU or modern integrated GPU with hardware video decode |
