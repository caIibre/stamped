use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;

use crate::catalog;

/// Per-style lyric look. Every field is clamped when saved.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct StyleCfg {
    /// How many lines stay visible at once (current plus neighbours), 1..7.
    pub lines: u32,
    /// Opacity of lines before the current one, 0..1.
    pub prev: f32,
    /// Opacity of the current line, 0..1.
    pub cur: f32,
    /// Opacity of lines after the current one, 0..1.
    pub next: f32,
    /// left | center | right
    pub align: String,
}

impl Default for StyleCfg {
    fn default() -> Self {
        Self { lines: 3, prev: 0.28, cur: 1.0, next: 0.48, align: "left".into() }
    }
}

impl StyleCfg {
    pub fn clamped(mut self) -> Self {
        self.lines = self.lines.clamp(1, 7);
        self.prev = self.prev.clamp(0.0, 1.0);
        self.cur = self.cur.clamp(0.0, 1.0);
        self.next = self.next.clamp(0.0, 1.0);
        if !matches!(self.align.as_str(), "left" | "center" | "right") {
            self.align = "left".into();
        }
        self
    }
}

const BLUR_TYPES: &[&str] = &["gaussian", "soft", "frosted", "dreamy", "none"];

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub style: String,
    pub preview_style: String,
    pub pinned: Vec<String>,
    pub font: String,
    pub size: f32,
    pub lyric_color: String,
    pub highlight_color: String,
    pub secondary_color: String,
    /// Colour of the wallpaper clock and date.
    pub clock_color: String,
    pub match_cover: bool,
    pub keep_awake: bool,
    pub show_lyrics: bool,
    /// Blurred album art and lyrics as the desktop and lock screen wallpaper.
    pub wallpaper: bool,
    /// macOS: show lyrics while the screen is unlocked too.
    pub show_when_unlocked: bool,
    /// Keep the manual lyric shift for every song.
    pub custom_sync_enabled: bool,
    /// None means "no explicit choice": lyrics show on the primary display only.
    pub show_on: Option<Vec<String>>,
    /// Lumen: ambient edge light on the wallpaper while music plays.
    pub ambient: bool,
    /// Pulse the ambient light with each word.
    pub ambient_pulse: bool,
    /// Ambient edge thickness, 0.2..1.
    pub ambient_thickness: f32,
    /// Ambient spill / glow, 0.1..1.
    pub ambient_glow: f32,
    /// Lyric entrance animation: smooth, glide, pop, fade or off.
    pub text_motion: String,
    /// Lumen: two-colour gradient (true) or one colour (false).
    pub ambient_gradient: bool,
    /// Lumen: hand-picked colours instead of the album cover colours.
    pub ambient_override: bool,
    pub ambient_primary: String,
    pub ambient_secondary: String,
    /// Lumen: share of the primary colour, 0.15..0.85.
    pub ambient_mix: f32,
    /// Old per-display selection (the glow now follows the wallpaper displays).
    pub ambient_displays: Option<Vec<String>>,
    /// Background blur strength in percent, 0..100.
    pub blur_strength: f32,
    /// gaussian | soft | frosted | dreamy | none
    pub blur_type: String,
    /// Screen placement, in percent of the panel. Clock/date and album art.
    pub clock_x: f32,
    pub clock_y: f32,
    pub show_clock: bool,
    pub art_x: f32,
    pub art_y: f32,
    pub art_size: f32,
    /// Wallpaper HUD positions in percent of the screen (x = centre, y = top).
    pub lyric_x: f32,
    pub lyric_y: f32,
    pub mark_x: f32,
    pub mark_y: f32,
    /// Per-style lyric customisation keyed by style id.
    pub style_configs: HashMap<String, StyleCfg>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            style: "karaoke".into(),
            preview_style: "karaoke".into(),
            pinned: vec![],
            font: "sf-pro".into(),
            size: 1.0,
            lyric_color: "#f3ead8".into(),
            highlight_color: "#f1d6a8".into(),
            secondary_color: "#e6ebf5".into(),
            clock_color: "#ffffff".into(),
            match_cover: true,
            keep_awake: true,
            show_lyrics: true,
            wallpaper: true,
            show_when_unlocked: true,
            custom_sync_enabled: false,
            show_on: None,
            ambient: true,
            ambient_pulse: true,
            ambient_thickness: 0.55,
            ambient_glow: 0.65,
            text_motion: "smooth".into(),
            ambient_gradient: true,
            ambient_override: false,
            ambient_primary: "#f1d6a8".into(),
            ambient_secondary: "#7aa8ff".into(),
            ambient_mix: 0.6,
            ambient_displays: None,
            blur_strength: 60.0,
            blur_type: "gaussian".into(),
            clock_x: 50.0,
            clock_y: 5.0,
            show_clock: true,
            art_x: 50.0,
            art_y: 36.0,
            art_size: 1.0,
            lyric_x: 50.0,
            lyric_y: 60.5,
            mark_x: 92.0,
            mark_y: 5.0,
            style_configs: HashMap::new(),
        }
    }
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct SettingsPatch {
    pub style: Option<String>,
    pub preview_style: Option<String>,
    pub pinned: Option<Vec<String>>,
    pub font: Option<String>,
    pub size: Option<f32>,
    pub lyric_color: Option<String>,
    pub highlight_color: Option<String>,
    pub secondary_color: Option<String>,
    pub clock_color: Option<String>,
    pub match_cover: Option<bool>,
    pub keep_awake: Option<bool>,
    pub show_lyrics: Option<bool>,
    pub wallpaper: Option<bool>,
    pub show_when_unlocked: Option<bool>,
    pub custom_sync_enabled: Option<bool>,
    pub show_on: Option<Vec<String>>,
    pub ambient: Option<bool>,
    pub ambient_pulse: Option<bool>,
    pub ambient_thickness: Option<f32>,
    pub ambient_glow: Option<f32>,
    pub text_motion: Option<String>,
    pub ambient_gradient: Option<bool>,
    pub ambient_override: Option<bool>,
    pub ambient_primary: Option<String>,
    pub ambient_secondary: Option<String>,
    pub ambient_mix: Option<f32>,
    pub ambient_displays: Option<Vec<String>>,
    pub blur_strength: Option<f32>,
    pub blur_type: Option<String>,
    pub clock_x: Option<f32>,
    pub clock_y: Option<f32>,
    pub show_clock: Option<bool>,
    pub art_x: Option<f32>,
    pub art_y: Option<f32>,
    pub art_size: Option<f32>,
    pub lyric_x: Option<f32>,
    pub lyric_y: Option<f32>,
    pub mark_x: Option<f32>,
    pub mark_y: Option<f32>,
    pub style_configs: Option<HashMap<String, StyleCfg>>,
}

pub const FONTS: &[&str] = &[
    "sf-pro", "sf-rounded", "new-york", "helvetica-neue", "avenir-next", "futura", "didot", "poppins", "geist", "figtree",
    "space-grotesk", "dm-sans", "playfair", "bebas-neue", "jetbrains-mono", "nunito", "jost", "bodoni-moda", "source-serif",
];

/// Built-in ids plus `custom:<id>` entries for fonts the user imported.
fn font_ok(id: &str) -> bool {
    if FONTS.contains(&id) {
        return true;
    }
    match id.strip_prefix("custom:") {
        Some(rest) => {
            !rest.is_empty()
                && rest.len() <= 64
                && rest.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        }
        None => false,
    }
}
pub const MOTIONS: &[&str] = &["smooth", "glide", "pop", "fade", "off"];

fn is_color(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 7 && b[0] == b'#' && b[1..].iter().all(|c| c.is_ascii_hexdigit())
}

pub fn sanitize(mut s: Settings, platform: &str) -> Settings {
    if !catalog::is_known(&s.style) || !catalog::available_on(platform, &s.style) {
        s.style = "visual".into();
    }
    if !catalog::is_known(&s.preview_style) || !catalog::available_on(platform, &s.preview_style) {
        s.preview_style = "karaoke".into();
    }
    s.pinned.retain(|id| catalog::is_known(id) && catalog::available_on(platform, id));
    s.pinned.dedup();
    if !font_ok(&s.font) {
        s.font = "sf-pro".into();
    }
    s.size = s.size.clamp(0.6, 2.0);
    if !is_color(&s.lyric_color) {
        s.lyric_color = "#f3ead8".into();
    }
    if !is_color(&s.highlight_color) {
        s.highlight_color = "#f1d6a8".into();
    }
    if !is_color(&s.secondary_color) {
        s.secondary_color = "#e6ebf5".into();
    }
    if !is_color(&s.clock_color) {
        s.clock_color = "#ffffff".into();
    }
    // The old black-and-white defaults become the navy-and-cream ones.
    if s.lyric_color.eq_ignore_ascii_case("#f4efe8")
        && s.highlight_color.eq_ignore_ascii_case("#f2a195")
        && s.secondary_color.eq_ignore_ascii_case("#ffffff")
    {
        s.lyric_color = "#f3ead8".into();
        s.highlight_color = "#f1d6a8".into();
        s.secondary_color = "#e6ebf5".into();
    }
    s.ambient_thickness = s.ambient_thickness.clamp(0.2, 1.0);
    s.ambient_glow = s.ambient_glow.clamp(0.1, 1.0);
    if !MOTIONS.contains(&s.text_motion.as_str()) {
        s.text_motion = "smooth".into();
    }
    s.ambient_mix = s.ambient_mix.clamp(0.15, 0.85);
    if !is_color(&s.ambient_primary) {
        s.ambient_primary = "#f1d6a8".into();
    }
    if !is_color(&s.ambient_secondary) {
        s.ambient_secondary = "#7aa8ff".into();
    }
    s.blur_strength = s.blur_strength.clamp(0.0, 100.0);
    if !BLUR_TYPES.contains(&s.blur_type.as_str()) {
        s.blur_type = "gaussian".into();
    }
    s.clock_x = s.clock_x.clamp(0.0, 100.0);
    s.clock_y = s.clock_y.clamp(0.0, 100.0);
    s.art_x = s.art_x.clamp(0.0, 100.0);
    s.art_y = s.art_y.clamp(0.0, 100.0);
    s.art_size = s.art_size.clamp(0.5, 1.6);
    s.lyric_x = s.lyric_x.clamp(0.0, 100.0);
    s.lyric_y = s.lyric_y.clamp(0.0, 100.0);
    s.mark_x = s.mark_x.clamp(0.0, 100.0);
    s.mark_y = s.mark_y.clamp(0.0, 100.0);
    s.style_configs = s
        .style_configs
        .into_iter()
        .filter(|(id, _)| catalog::is_known(id))
        .map(|(id, cfg)| (id, cfg.clamped()))
        .collect();
    s
}

impl Settings {
    pub fn load(path: &Path, platform: &str) -> Settings {
        let raw = std::fs::read_to_string(path).ok();
        let parsed = raw.and_then(|t| serde_json::from_str::<Settings>(&t).ok());
        sanitize(parsed.unwrap_or_default(), platform)
    }

    pub fn save(&self, path: &Path) {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Ok(text) = serde_json::to_string_pretty(self) {
            let tmp = path.with_extension("json.tmp");
            if std::fs::write(&tmp, text).is_ok() {
                let _ = std::fs::rename(&tmp, path);
            }
        }
    }

    /// Applies a patch of user changes. Returns true when anything changed.
    pub fn apply(&mut self, patch: SettingsPatch, platform: &str) -> bool {
        let before = serde_json::to_string(self).unwrap_or_default();
        if let Some(v) = patch.style {
            if catalog::is_known(&v) && catalog::available_on(platform, &v) {
                self.style = v;
            }
        }
        if let Some(v) = patch.preview_style {
            if catalog::is_known(&v) && catalog::available_on(platform, &v) {
                self.preview_style = v;
            }
        }
        if let Some(mut v) = patch.pinned {
            v.retain(|id| catalog::is_known(id) && catalog::available_on(platform, id));
            v.dedup();
            self.pinned = v;
        }
        if let Some(v) = patch.font {
            if font_ok(&v) {
                self.font = v;
            }
        }
        if let Some(v) = patch.size {
            self.size = v.clamp(0.6, 2.0);
        }
        if let Some(v) = patch.lyric_color {
            if is_color(&v) {
                self.lyric_color = v.to_lowercase();
                self.match_cover = false;
            }
        }
        if let Some(v) = patch.highlight_color {
            if is_color(&v) {
                self.highlight_color = v.to_lowercase();
                self.match_cover = false;
            }
        }
        if let Some(v) = patch.secondary_color {
            if is_color(&v) {
                self.secondary_color = v.to_lowercase();
                self.match_cover = false;
            }
        }
        if let Some(v) = patch.clock_color {
            if is_color(&v) {
                self.clock_color = v.to_lowercase();
            }
        }
        if let Some(v) = patch.match_cover {
            self.match_cover = v;
        }
        if let Some(v) = patch.keep_awake {
            self.keep_awake = v;
        }
        if let Some(v) = patch.show_lyrics {
            self.show_lyrics = v;
        }
        if let Some(v) = patch.wallpaper {
            self.wallpaper = v;
        }
        if let Some(v) = patch.show_when_unlocked {
            self.show_when_unlocked = v;
        }
        if let Some(v) = patch.custom_sync_enabled {
            self.custom_sync_enabled = v;
        }
        if let Some(v) = patch.show_on {
            self.show_on = Some(v);
        }
        if let Some(v) = patch.ambient {
            self.ambient = v;
        }
        if let Some(v) = patch.ambient_pulse {
            self.ambient_pulse = v;
        }
        if let Some(v) = patch.ambient_thickness {
            self.ambient_thickness = v.clamp(0.2, 1.0);
        }
        if let Some(v) = patch.ambient_glow {
            self.ambient_glow = v.clamp(0.1, 1.0);
        }
        if let Some(v) = patch.text_motion {
            if MOTIONS.contains(&v.as_str()) {
                self.text_motion = v;
            }
        }
        if let Some(v) = patch.ambient_gradient {
            self.ambient_gradient = v;
        }
        if let Some(v) = patch.ambient_override {
            self.ambient_override = v;
        }
        if let Some(v) = patch.ambient_primary {
            if is_color(&v) {
                self.ambient_primary = v.to_lowercase();
            }
        }
        if let Some(v) = patch.ambient_secondary {
            if is_color(&v) {
                self.ambient_secondary = v.to_lowercase();
            }
        }
        if let Some(v) = patch.ambient_mix {
            self.ambient_mix = v.clamp(0.15, 0.85);
        }
        if let Some(v) = patch.ambient_displays {
            self.ambient_displays = Some(v);
        }
        if let Some(v) = patch.blur_strength {
            self.blur_strength = v.clamp(0.0, 100.0);
        }
        if let Some(v) = patch.blur_type {
            if BLUR_TYPES.contains(&v.as_str()) {
                self.blur_type = v;
            }
        }
        if let Some(v) = patch.clock_x {
            self.clock_x = v.clamp(0.0, 100.0);
        }
        if let Some(v) = patch.clock_y {
            self.clock_y = v.clamp(0.0, 100.0);
        }
        if let Some(v) = patch.show_clock {
            self.show_clock = v;
        }
        if let Some(v) = patch.art_x {
            self.art_x = v.clamp(0.0, 100.0);
        }
        if let Some(v) = patch.art_y {
            self.art_y = v.clamp(0.0, 100.0);
        }
        if let Some(v) = patch.art_size {
            self.art_size = v.clamp(0.5, 1.6);
        }
        if let Some(v) = patch.lyric_x {
            self.lyric_x = v.clamp(0.0, 100.0);
        }
        if let Some(v) = patch.lyric_y {
            self.lyric_y = v.clamp(0.0, 100.0);
        }
        if let Some(v) = patch.mark_x {
            self.mark_x = v.clamp(0.0, 100.0);
        }
        if let Some(v) = patch.mark_y {
            self.mark_y = v.clamp(0.0, 100.0);
        }
        if let Some(v) = patch.style_configs {
            self.style_configs = v
                .into_iter()
                .filter(|(id, _)| catalog::is_known(id))
                .map(|(id, cfg)| (id, cfg.clamped()))
                .collect();
        }
        let after = serde_json::to_string(self).unwrap_or_default();
        before != after
    }
}
