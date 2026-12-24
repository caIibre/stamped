//! Custom lyric fonts: imported from a local file or downloaded from a URL,
//! stored under the app config folder as `fonts/<id>.<ext>` with an index file.

use std::path::PathBuf;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::state::AppState;
use crate::util;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredFont {
    pub id: String,
    pub name: String,
    pub family: String,
    pub ext: String,
    pub source: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FontOut {
    pub id: String,
    pub name: String,
    pub family: String,
    pub ext: String,
    pub source: String,
    pub data_url: String,
}

const MAX_FONT_BYTES: usize = 12 * 1024 * 1024;
const EXTS: &[&str] = &["ttf", "otf", "woff", "woff2"];

fn fonts_dir(app: &AppHandle) -> PathBuf {
    let state = app.state::<AppState>();
    let base = state
        .settings_path
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| state.cache_dir.clone());
    base.join("fonts")
}

fn index_path(app: &AppHandle) -> PathBuf {
    fonts_dir(app).join("index.json")
}

fn read_index(app: &AppHandle) -> Vec<StoredFont> {
    std::fs::read_to_string(index_path(app))
        .ok()
        .and_then(|t| serde_json::from_str::<Vec<StoredFont>>(&t).ok())
        .unwrap_or_default()
}

fn write_index(app: &AppHandle, list: &[StoredFont]) {
    let dir = fonts_dir(app);
    let _ = std::fs::create_dir_all(&dir);
    if let Ok(text) = serde_json::to_string_pretty(list) {
        let tmp = dir.join("index.json.tmp");
        if std::fs::write(&tmp, text).is_ok() {
            let _ = std::fs::rename(&tmp, dir.join("index.json"));
        }
    }
}

fn mime_for(ext: &str) -> &'static str {
    match ext {
        "otf" => "font/otf",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        _ => "font/ttf",
    }
}

fn sniff_ext(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"wOF2") {
        Some("woff2")
    } else if bytes.starts_with(b"wOFF") {
        Some("woff")
    } else if bytes.starts_with(b"OTTO") {
        Some("otf")
    } else if bytes.starts_with(&[0x00, 0x01, 0x00, 0x00]) || bytes.starts_with(b"true") || bytes.starts_with(b"ttcf") {
        Some("ttf")
    } else {
        None
    }
}

fn slug(name: &str) -> String {
    let mut out = String::new();
    for c in name.chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c.to_ascii_lowercase());
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
        if out.len() >= 28 {
            break;
        }
    }
    out.trim_matches('-').to_string()
}

fn short_hash(data: &[u8]) -> String {
    let mut h: u32 = 2166136261;
    for b in data.iter().step_by(7) {
        h ^= *b as u32;
        h = h.wrapping_mul(16777619);
    }
    format!("{:06x}", h & 0xffffff)
}

fn out_for(app: &AppHandle, f: &StoredFont) -> Option<FontOut> {
    let path = fonts_dir(app).join(format!("{}.{}", f.id, f.ext));
    let bytes = std::fs::read(path).ok()?;
    Some(FontOut {
        id: f.id.clone(),
        name: f.name.clone(),
        family: f.family.clone(),
        ext: f.ext.clone(),
        source: f.source.clone(),
        data_url: format!("data:{};base64,{}", mime_for(&f.ext), util::b64_encode(&bytes)),
    })
}

fn store_font(app: &AppHandle, name: String, ext_hint: Option<String>, bytes: Vec<u8>, source: &str) -> Result<FontOut, String> {
    if bytes.is_empty() {
        return Err("The file is empty.".into());
    }
    if bytes.len() > MAX_FONT_BYTES {
        return Err("That font is larger than 12 MB.".into());
    }
    let ext = match sniff_ext(&bytes) {
        Some(e) => e.to_string(),
        None => {
            let hint = ext_hint.unwrap_or_default().to_lowercase();
            if EXTS.contains(&hint.as_str()) {
                return Err("That file is not a valid TTF or OTF font.".into());
            }
            return Err("That link is not a TTF, OTF, WOFF or WOFF2 font.".into());
        }
    };
    let cleaned: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == ' ' || *c == '-' || *c == '_')
        .collect();
    let display = {
        let t = cleaned.trim();
        if t.is_empty() {
            "Custom font".to_string()
        } else {
            t.chars().take(40).collect()
        }
    };
    let digest = short_hash(&bytes);
    let base = slug(&display);
    let id = if base.is_empty() { format!("font-{digest}") } else { format!("{base}-{digest}") };
    let family = format!("Stamped Custom {}", digest);
    let dir = fonts_dir(app);
    std::fs::create_dir_all(&dir).map_err(|e| format!("Could not create the fonts folder: {e}"))?;
    let stored = StoredFont { id: id.clone(), name: display, family, ext: ext.clone(), source: source.to_string() };
    std::fs::write(dir.join(format!("{id}.{ext}")), &bytes).map_err(|e| format!("Could not save the font: {e}"))?;
    let mut list = read_index(app);
    list.retain(|f| f.id != id);
    list.push(stored.clone());
    write_index(app, &list);
    out_for(app, &stored).ok_or_else(|| "Could not read the saved font.".to_string())
}

/// Saves a font sent from the UI as a base64 data URL.
#[tauri::command]
pub fn save_custom_font(app: AppHandle, name: String, ext: String, data_url: String) -> Result<FontOut, String> {
    let payload = match data_url.find("base64,") {
        Some(i) => &data_url[i + 7..],
        None => data_url.as_str(),
    };
    let bytes = util::b64_decode(payload).ok_or_else(|| "Could not read the font data.".to_string())?;
    store_font(&app, name, Some(ext), bytes, "local")
}

/// Downloads a font from a direct link (.ttf, .otf, .woff or .woff2).
#[tauri::command]
pub async fn import_font_url(app: AppHandle, url: String) -> Result<FontOut, String> {
    let raw = url.trim().to_string();
    let lower = raw.to_lowercase();
    if !(lower.starts_with("http://") || lower.starts_with("https://")) {
        return Err("Paste a full link that starts with http:// or https://".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let client = reqwest::blocking::Client::builder()
            .timeout(Duration::from_secs(25))
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Stamped/2.2")
            .build()
            .map_err(|e| format!("Network error: {e}"))?;
        let res = client.get(&raw).send().map_err(|e| format!("Could not download the font: {e}"))?;
        if !res.status().is_success() {
            return Err(format!("The link returned HTTP {}.", res.status().as_u16()));
        }
        let final_url = res.url().to_string();
        let path_part = final_url.split(['?', '#']).next().unwrap_or("");
        let fname = path_part.rsplit('/').next().unwrap_or("font");
        let (stem, ext) = match fname.rsplit_once('.') {
            Some((s, e)) => (s.to_string(), e.to_lowercase()),
            None => (fname.to_string(), String::new()),
        };
        if !ext.is_empty() && !EXTS.contains(&ext.as_str()) {
            return Err("That link does not end in .ttf, .otf, .woff or .woff2.".into());
        }
        let bytes = res.bytes().map_err(|e| format!("Download stopped early: {e}"))?.to_vec();
        let clean_stem = stem.replace(['%', '+'], " ").trim().to_string();
        store_font(&app, if clean_stem.is_empty() { "Custom font".into() } else { clean_stem }, Some(ext), bytes, "url")
    })
    .await
    .map_err(|e| format!("Font task failed: {e}"))?
}

#[tauri::command]
pub fn get_custom_fonts(app: AppHandle) -> Vec<FontOut> {
    read_index(&app).iter().filter_map(|f| out_for(&app, f)).collect()
}

#[tauri::command]
pub fn delete_custom_font(app: AppHandle, id: String) -> Vec<FontOut> {
    let safe: String = id.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').collect();
    if safe.is_empty() || safe != id {
        return get_custom_fonts(app);
    }
    let mut list = read_index(&app);
    let dir = fonts_dir(&app);
    list.retain(|f| {
        if f.id == safe {
            let _ = std::fs::remove_file(dir.join(format!("{}.{}", f.id, f.ext)));
            false
        } else {
            true
        }
    });
    write_index(&app, &list);
    get_custom_fonts(app)
}
