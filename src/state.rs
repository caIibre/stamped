use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::player::PlayerState;
use crate::settings::{Settings, SettingsPatch};

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DisplayInfo {
    pub key: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    pub scale: f64,
    pub primary: bool,
    pub enabled: bool,
}


#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Artwork {
    pub key: String,
    pub mime: String,
    pub data_url: String,
    pub animated: bool,

    #[serde(default)]
    pub visualiser_url: String,
    #[serde(default)]
    pub visualiser_mime: String,
    #[serde(default)]
    pub visualiser_checked: bool,
}


#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Visualiser {
    pub key: String,
    pub mime: String,
    pub data_url: String,
}

#[derive(Default)]
pub struct Shift {
    pub track_key: String,

    pub secs: f64,
}

pub struct AppState {
    pub settings: Mutex<Settings>,
    pub settings_path: PathBuf,
    pub cache_dir: PathBuf,
    pub player: Mutex<PlayerState>,
    pub shift: Mutex<Shift>,
    pub art: Mutex<Option<Artwork>>,

    pub wallpaper_parented: AtomicBool,
    pub song_idle: AtomicBool,
    pub quit: AtomicBool,
    pub refresh: AtomicBool,
    pub version: String,
    pub platform: &'static str,
}

pub fn platform() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        "linux"
    }
}

impl AppState {
    pub fn init(app: &AppHandle) -> Result<AppState, Box<dyn std::error::Error>> {
        let platform = platform();
        let config_dir = app.path().config_dir()?.join("Stamped");
        let cache_dir = app.path().cache_dir().unwrap_or_else(|_| config_dir.clone()).join("Stamped");
        let settings_path = config_dir.join("settings.json");
        let settings = Settings::load(&settings_path, platform);
        let version = app.package_info().version.to_string();
        Ok(AppState {
            settings: Mutex::new(settings),
            settings_path,
            cache_dir,
            player: Mutex::new(PlayerState::default()),
            shift: Mutex::new(Shift::default()),
            art: Mutex::new(None),
            wallpaper_parented: AtomicBool::new(false),
            song_idle: AtomicBool::new(true),
            quit: AtomicBool::new(false),
            refresh: AtomicBool::new(false),
            version,
            platform,
        })
    }
}

#[cfg(windows)]
fn friendly_name(device: &str) -> Option<String> {
    use windows::Win32::Graphics::Gdi::{EnumDisplayDevicesW, DISPLAY_DEVICEW};
    use windows::core::PCWSTR;
    if device.is_empty() {
        return None;
    }
    let wide: Vec<u16> = device.encode_utf16().chain(std::iter::once(0)).collect();
    let mut dd = DISPLAY_DEVICEW::default();
    dd.cb = std::mem::size_of::<DISPLAY_DEVICEW>() as u32;
    let ok = unsafe { EnumDisplayDevicesW(PCWSTR(wide.as_ptr()), 0, &mut dd, 0) };
    if ok.as_bool() {
        let len = dd.DeviceString.iter().position(|&c| c == 0).unwrap_or(0);
        if len > 0 {
            return Some(String::from_utf16_lossy(&dd.DeviceString[..len]));
        }
    }
    None
}

#[cfg(not(windows))]
fn friendly_name(_device: &str) -> Option<String> {
    None
}

fn same_monitor(a: &tauri::Monitor, b: &tauri::Monitor) -> bool {
    a.position() == b.position() && a.size() == b.size()
}


pub fn displays(app: &AppHandle) -> Vec<DisplayInfo> {
    let monitors = app.available_monitors().unwrap_or_default();
    let primary = app.primary_monitor().ok().flatten();
    let show_on = app.state::<AppState>().settings.lock().map(|s| s.show_on.clone()).unwrap_or(None);

    let mut list: Vec<Option<DisplayInfo>> = Vec::with_capacity(monitors.len());
    for (i, m) in monitors.iter().enumerate() {
        let is_primary = primary.as_ref().map(|p| same_monitor(m, p)).unwrap_or(i == 0);
        let key = m.name().cloned().unwrap_or_else(|| format!("display-{i}"));
        let friendly = friendly_name(&key).filter(|n| !n.trim().is_empty());
        let name = match friendly {
            Some(n) if !n.to_lowercase().contains("generic") => n,
            Some(_) => format!("Display {} · {}×{}", i + 1, m.size().width, m.size().height),
            None => {
                if cfg!(target_os = "macos") {
                    format!("Display {} · {}×{}", i + 1, m.size().width, m.size().height)
                } else {
                    format!("Built-in Display {} · {}×{}", i + 1, m.size().width, m.size().height)
                }
            }
        };
        let enabled = match &show_on {
            None => is_primary,
            Some(list) => list.contains(&key),
        };
        list.push(Some(DisplayInfo {
            key,
            name,
            width: m.size().width,
            height: m.size().height,
            x: m.position().x,
            y: m.position().y,
            scale: m.scale_factor(),
            primary: is_primary,
            enabled,
        }));
    }
    let mut out: Vec<DisplayInfo> = list.into_iter().flatten().collect();
    out.sort_by_key(|d| if d.primary { 0 } else { 1 });
    out
}


pub fn apply_patch(app: &AppHandle, patch: SettingsPatch) -> Settings {
    let state = app.state::<AppState>();
    let platform = state.platform;
    let provider_patch = patch.provider.is_some();


    let tray_sig = |s: &Settings| {
        format!(
            "{:?}|{:?}|{}|{}|{}|{}|{:?}",
            s.style, s.pinned, s.keep_awake, s.wallpaper, s.ambient, s.size, s.show_on
        )
    };
    let (changed, updated, tray_changed) = {
        let mut s = state.settings.lock().unwrap();
        let before = tray_sig(&s);
        let changed = s.apply(patch, platform);
        if changed {
            s.save(&state.settings_path);
        }
        let tray_changed = changed && before != tray_sig(&s);
        (changed, s.clone(), tray_changed)
    };
    if changed {
        if provider_patch {
            state.refresh.store(true, Ordering::SeqCst);
        }
        let _ = app.emit("settings:changed", &updated);
        crate::wallpaper::sync(app);
        crate::ambient::sync(app);
        if tray_changed {
            crate::tray::rebuild(app);
        }
    }
    updated
}
