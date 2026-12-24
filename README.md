# Stamped

Synced lyrics on your desktop. A Tauri app: a small Rust backend drives the Windows media
sessions and synced lyrics, and a small webview UI draws the window, the album-art wallpaper
and the ambient edge light.

Stamped shows the song playing in Spotify or Apple Music as styled, word-by-word lyrics on
your wallpaper and on the desktop edges, with a small window to pick and tune styles, manage
fonts, and control the ambient light.

## Features

- **22 Windows styles** (24 on macOS)
  - Kinetic type: Ship, Fisheye, Visual, Fisheye Visual, Wall, Butter, Slot Machine, Silk,
    Prism, Ticker
  - Sing-along: Karaoke, Liner
  - Motion scenes: Codestyle, Codestyle Visual, Branches, Web, Constellation, Zine
  - Dot art: Record, Magnetic Rose, Ripple
  - Phone screens (macOS): Native Design, Native Design Money, Native Design Map,
    Native Design Notifications
- **Highlight modes**: Sweep (default, left-to-right word fill), Pop, Glow, Marker, Line, Off.
- **Text motion**: Smooth, Glide, Pop, Fade, Off.
- **Wallpaper under desktop icons**: the lyrics window is parented to Explorer's desktop host
  (`WorkerW`), so it sits behind icons and never takes focus. A lock-screen snapshot uses the
  same renderer.
- **Ambient edge light**: click-through, topmost, per-display windows on the monitor edges
  with pulse, thickness, glow, gradient, colour override and mix controls.
- **Local files**: a Spotify local file shows its tag title and artist. When no lyrics exist,
  the album art is centred and the lyrics are hidden.
- **Live preview** in the main window with prev/next chevrons, pin/use, animated stage and a
  style sheet with family filters.
- **Panels**: Style, Size, Text, Visuals, Screen, Colours. Fonts: 19 built-in families plus
  custom TTF/OTF import from a file or URL.
- **Player popover**: player status, lyric timing nudge (+/- 0.1 s) with "Keep my offset", and
  the Discord link.
- **Tray menu**: Open Stamped, pinned styles, Style sheet, Wallpaper, Ambient, Keep Screen
  Awake, Show Lyrics, Text Size, Display, Discord, Quit. Closing the main window hides it to
  the tray.
- **Demo mode** so everything runs without a player.

## Requirements

- Windows 10/11 (WebView2 runtime) and Rust 1.98.
- macOS builds use the same source (see `src/player/macos.rs`).

## Build and run

```bash
cargo build
target/debug/stamped.exe --demo
```

Release build:

```bash
cargo build --release
```

The binary is `target/release/stamped.exe`. `--demo` plays the bundled demo track
(`ui/assets/demo.json`) instead of reading the system media session.

## Layout

```
.
├── Cargo.toml
├── build.rs
├── tauri.conf.json
├── capabilities/
│   └── default.json          Window permissions for main, wallpaper-* and ambient-*
├── icons/                    App icons (png + ico)
├── ui/                       Webview frontend
│   ├── index.html            Main window
│   ├── wallpaper.html        Wallpaper / lock-screen surface
│   ├── ambient.html          Ambient edge light surface
│   ├── assets/               Demo song, app icon, bundled fonts
│   ├── css/                  Theme and per-surface styles
│   └── js/
│       ├── window/main.js    Main window UI
│       ├── wallpaper/main.js Wallpaper renderer and snapshot
│       ├── ambient/main.js   Ambient edge renderer
│       ├── shared/           Bridge, catalogue, lyrics, art, fonts, icons
│       └── styles/           All lyric style renderers
└── src/
    ├── main.rs               Tauri entry
    ├── lib.rs                Tauri builder and command registration
    ├── commands.rs           IPC commands
    ├── state.rs              Shared app state, displays, settings patches
    ├── settings.rs           Settings model, validation, persistence
    ├── catalog.rs            Style catalogue, platform availability
    ├── wallpaper.rs          WorkerW parenting and lock-screen snapshot
    ├── ambient.rs            Ambient edge windows
    ├── tray.rs               Tray icon and menu
    ├── fonts.rs              Custom font import, storage, removal
    ├── power.rs              Keep-screen-awake
    ├── util.rs               Small shared helpers
    ├── lyrics/
    │   ├── mod.rs            Lyrics types
    │   ├── model.rs          Line and word structures
    │   ├── parse.rs          LRC, LyricsPlus and TTML parsers
    │   ├── providers.rs      Fetch, cache, local-file handling
    │   └── palette.rs        Album-cover palette extraction
    └── player/
        ├── mod.rs            Player loop, lyric fetch, timing
        ├── windows.rs        Windows SMTC reader
        ├── macos.rs          macOS AppleScript reader
        └── demo.rs           Built-in demo track
```

## How it works

- **Rendering**: the webview draws the UI. The Rust side owns window creation, the
  wallpaper and ambient surfaces, and the player loop.
- **Player**: a background thread polls the Windows system media transport controls for
  Spotify or Apple Music. Track changes reset the timing nudge (unless kept), fetch lyrics,
  load album art and extract a palette.
- **Clock**: the backend smooths the player position and emits `player:tick` so lyrics stay
  on time even when the media session updates slowly or a remote device is playing.
- **Lyrics**: providers are queried in order and cached on disk under `%LOCALAPPDATA%\Stamped`.
  Results carry the track key and are discarded if the song changed.
- **Wallpaper**: a `wallpaper-*` window per enabled display is reparented under Explorer's
  `WorkerW` so it sits behind desktop icons. The same renderer produces a snapshot for the
  lock screen and the static desktop fallback.
- **Ambient light**: colours come from the cover palette or the chosen ambient colours,
  mixed by the Mix slider. Ambient windows are transparent, click-through and topmost.
- **Settings**: `%APPDATA%\Stamped\settings.json`. Custom fonts live in
  `%APPDATA%\Stamped\fonts`.

## Keyboard

- `<-` / `->` in the stage steps to the previous or next style.
- `Esc` closes an open panel, the player popover, or the styles sheet.

## Fonts

Bundled fonts in `ui/assets/fonts/` are open-source faces: Figtree, Poppins, Geist,
Space Grotesk, DM Sans, JetBrains Mono, Nunito, Jost, Playfair Display, Bebas Neue,
Bodoni Moda and Source Serif 4. Built-in entries such as SF Pro, New York, Futura or Didot
resolve to those bundles when the system font is not installed. Custom TTF/OTF fonts are
added from Text > Fonts.
