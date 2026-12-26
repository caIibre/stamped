use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;

use crate::catalog;


#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct StyleCfg {

    pub lines: u32,

    pub prev: f32,

    pub cur: f32,

    pub next: f32,

    pub align: String,
}

impl Default for StyleCfg {
    fn default() -> Self {
        Self { lines: 1, prev: 0.28, cur: 1.0, next: 0.48, align: "center".into() }
    }
}

impl StyleCfg {
    pub fn clamped(mut self) -> Self {
        self.lines = self.lines.clamp(1, 7);
        self.prev = self.prev.clamp(0.0, 1.0);
        self.cur = self.cur.clamp(0.0, 1.0);
        self.next = self.next.clamp(0.0, 1.0);
        if !matches!(self.align.as_str(), "left" | "center" | "right") {
            self.align = "center".into();
        }
        self
    }
}

const BLUR_TYPES: &[&str] = &["gaussian", "soft", "frosted", "dreamy", "none"];
const TRANSITIONS: &[&str] = &["smooth", "fade", "slide", "zoom", "blur", "flip", "rise", "none"];
const QUALITIES: &[&str] = &["720p", "1080p", "1440p"];
const USAGE: &[&str] = &["eco", "balanced", "ultra"];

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
    pub highlight_fx: String,
    pub pinned_seeded: bool,

    pub clock_color: String,
    pub match_cover: bool,
    pub keep_awake: bool,
    pub show_lyrics: bool,

    pub wallpaper: bool,

    pub show_when_unlocked: bool,

    pub custom_sync_enabled: bool,

    pub provider: String,

    pub show_on: Option<Vec<String>>,

    pub ambient: bool,

    pub ambient_pulse: bool,

    pub ambient_thickness: f32,

    pub ambient_glow: f32,

    pub text_motion: String,

    pub ambient_gradient: bool,

    pub ambient_override: bool,
    pub ambient_primary: String,
    pub ambient_secondary: String,

    pub ambient_mix: f32,

    pub ambient_displays: Option<Vec<String>>,

    pub blur_strength: f32,

    pub blur_type: String,

    pub transition: String,

    pub transition_ms: f32,

    pub fps: f32,
    pub render_quality: String,
    pub usage_mode: String,

    pub clock_x: f32,
    pub clock_y: f32,
    pub show_clock: bool,
    pub art_x: f32,
    pub art_y: f32,
    pub art_size: f32,

    pub lyric_x: f32,
    pub lyric_y: f32,
    pub mark_x: f32,
    pub mark_y: f32,

    pub style_configs: HashMap<String, StyleCfg>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            style: "liner".into(),
            preview_style: "liner".into(),
            pinned: vec!["liner".into()],
            pinned_seeded: true,
            font: "sf-pro".into(),
            size: 0.8,
            lyric_color: "#f3ead8".into(),
            highlight_color: "#f1d6a8".into(),
            secondary_color: "#e6ebf5".into(),
            highlight_fx: "sweep".into(),
            clock_color: "#ffffff".into(),
            match_cover: true,
            keep_awake: true,
            show_lyrics: true,
            wallpaper: true,
            show_when_unlocked: true,
            custom_sync_enabled: false,
            provider: "auto".into(),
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
            blur_type: "frosted".into(),
            transition: "smooth".into(),
            transition_ms: 900.0,
            fps: 60.0,
            render_quality: "1080p".into(),
            usage_mode: "eco".into(),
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
    pub highlight_fx: Option<String>,
    pub clock_color: Option<String>,
    pub match_cover: Option<bool>,
    pub keep_awake: Option<bool>,
    pub show_lyrics: Option<bool>,
    pub wallpaper: Option<bool>,
    pub show_when_unlocked: Option<bool>,
    pub custom_sync_enabled: Option<bool>,
    pub provider: Option<String>,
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
    pub transition: Option<String>,
    pub transition_ms: Option<f32>,
    pub fps: Option<f32>,
    pub render_quality: Option<String>,
    pub usage_mode: Option<String>,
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
pub const HIGHLIGHT_FX: &[&str] = &["sweep", "glow", "classic", "soft"];

fn is_color(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 7 && b[0] == b'#' && b[1..].iter().all(|c| c.is_ascii_hexdigit())
}

pub fn sanitize(mut s: Settings, platform: &str) -> Settings {
    if !s.pinned_seeded {
        s.pinned = vec!["liner".into()];
        s.pinned_seeded = true;
    }
    if !catalog::is_known(&s.style) || !catalog::available_on(platform, &s.style) {
        s.style = "liner".into();
    }
    if !catalog::is_known(&s.preview_style) || !catalog::available_on(platform, &s.preview_style) {
        s.preview_style = "liner".into();
    }
    let mut seen = std::collections::HashSet::new();
    s.pinned.retain(|id| catalog::is_known(id) && catalog::available_on(platform, id) && seen.insert(id.clone()));
    if !HIGHLIGHT_FX.contains(&s.highlight_fx.as_str()) {
        s.highlight_fx = "sweep".into();
    }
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

    if s.lyric_color.eq_ignore_ascii_case("#f4efe8")
        && s.highlight_color.eq_ignore_ascii_case("#f2a195")
        && s.secondary_color.eq_ignore_ascii_case("#ffffff")
    {
        s.lyric_color = "#f3ead8".into();
        s.highlight_color = "#f1d6a8".into();
        s.secondary_color = "#e6ebf5".into();
    }
    if !matches!(s.provider.as_str(), "auto" | "spotify" | "apple" | "liner") {
        s.provider = "auto".into();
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
    if !TRANSITIONS.contains(&s.transition.as_str()) {
        s.transition = "smooth".into();
    }
    s.transition_ms = s.transition_ms.clamp(200.0, 2400.0);
    s.fps = s.fps.clamp(24.0, 120.0);
    if !QUALITIES.contains(&s.render_quality.as_str()) {
        s.render_quality = "1080p".into();
    }
    if !USAGE.contains(&s.usage_mode.as_str()) {
        s.usage_mode = "eco".into();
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
        let mut value = raw.and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok());
        if let Some(obj) = value.as_mut().and_then(|v| v.as_object_mut()) {
            if !obj.contains_key("pinnedSeeded") {
                obj.insert("pinned".into(), serde_json::json!(["liner"]));
                obj.insert("pinnedSeeded".into(), serde_json::json!(true));
            }
        }
        let parsed = value.and_then(|v| serde_json::from_value::<Settings>(v).ok());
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
        if let Some(v) = patch.highlight_fx {
            if HIGHLIGHT_FX.contains(&v.as_str()) {
                self.highlight_fx = v;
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
        if let Some(v) = patch.provider {
            if matches!(v.as_str(), "auto" | "spotify" | "apple" | "liner") {
                self.provider = v;
            }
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
        if let Some(v) = patch.transition {
            if TRANSITIONS.contains(&v.as_str()) {
                self.transition = v;
            }
        }
        if let Some(v) = patch.transition_ms {
            self.transition_ms = v.clamp(200.0, 2400.0);
        }
        if let Some(v) = patch.fps {
            self.fps = v.clamp(24.0, 120.0);
        }
        if let Some(v) = patch.render_quality {
            if QUALITIES.contains(&v.as_str()) {
                self.render_quality = v;
            }
        }
        if let Some(v) = patch.usage_mode {
            if USAGE.contains(&v.as_str()) {
                self.usage_mode = v;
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
