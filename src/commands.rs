use std::sync::atomic::Ordering;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

use crate::player::{Installed, PlayerState};
use crate::settings::{Settings, SettingsPatch};
use crate::state::{self, AppState, Artwork, DisplayInfo};

pub const DISCORD_URL: &str = "https://discord.gg/dyhF7492h2";
pub const SPOTIFY_INSTALL_URL: &str = "https://www.spotify.com/download/";
pub const APPLE_MUSIC_INSTALL_URL: &str = "https://apps.microsoft.com/detail/9pfhdd62mxs1";
pub const LINER_INSTALL_URL: &str = "https://github.com/tryliner/desktop/releases/latest";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BootState {
    pub settings: Settings,
    pub platform: &'static str,
    pub displays: Vec<DisplayInfo>,
    pub player: PlayerState,
    pub installed: Installed,
    pub version: String,
    pub discord_url: &'static str,
}

fn merged_installed(app: &AppHandle) -> Installed {
    let mut inst = crate::player::installed();
    if let Ok(p) = app.state::<AppState>().player.lock() {
        inst.spotify |= p.spotify_open;
        inst.apple |= p.apple_open;
        inst.liner |= p.liner_open;
    }
    inst
}

#[tauri::command]
pub fn get_boot_state(app: AppHandle) -> BootState {
    let state = app.state::<AppState>();
    let settings = state.settings.lock().map(|s| s.clone()).unwrap_or_default();
    let player = state.player.lock().map(|p| p.clone()).unwrap_or_default();
    BootState {
        settings,
        platform: state.platform,
        displays: state::displays(&app),
        player,
        installed: merged_installed(&app),
        version: state.version.clone(),
        discord_url: DISCORD_URL,
    }
}


#[tauri::command]
pub fn provider_installed(app: AppHandle) -> Installed {
    merged_installed(&app)
}


#[tauri::command]
pub fn perf_stats() -> crate::perf::PerfStats {
    crate::perf::stats()
}

#[tauri::command]
pub fn open_provider_install(provider: String) -> bool {
    let mac = cfg!(target_os = "macos");
    let url = match provider.as_str() {
        "spotify" => {
            if mac {
                "https://www.spotify.com/download/mac/"
            } else {
                SPOTIFY_INSTALL_URL
            }
        }
        "apple" => {
            if mac {
                "https://music.apple.com/"
            } else {
                APPLE_MUSIC_INSTALL_URL
            }
        }
        "liner" => LINER_INSTALL_URL,
        _ => return false,
    };
    crate::util::open_url(url);
    true
}

#[tauri::command]
pub async fn update_settings(app: AppHandle, patch: SettingsPatch) -> Settings {
    state::apply_patch(&app, patch)
}


#[tauri::command]
pub fn nudge_shift(app: AppHandle, delta: i32) -> PlayerState {
    let state = app.state::<AppState>();
    let mut ps = state.player.lock().map(|p| p.clone()).unwrap_or_default();
    if ps.track.is_some() {
        if let Ok(mut shift) = state.shift.lock() {
            let stepped = (shift.secs + delta as f64 * 0.1).clamp(-15.0, 15.0);
            shift.secs = (stepped * 10.0).round() / 10.0;
            ps.shift_secs = shift.secs;
        }
        if let Ok(mut guard) = state.player.lock() {
            guard.shift_secs = ps.shift_secs;
        }
        let _ = app.emit("player:state", &ps);
    }
    ps
}

#[tauri::command]
pub fn refresh_player(app: AppHandle) {
    app.state::<AppState>().refresh.store(true, Ordering::SeqCst);
}

#[tauri::command]
pub fn get_player_state(app: AppHandle) -> PlayerState {
    app.state::<AppState>().player.lock().map(|p| p.clone()).unwrap_or_default()
}

#[tauri::command]
pub fn list_displays(app: AppHandle) -> Vec<DisplayInfo> {
    state::displays(&app)
}


#[tauri::command]
pub fn get_artwork(app: AppHandle) -> Option<Artwork> {
    app.state::<AppState>().art.lock().ok().and_then(|g| g.clone())
}


#[tauri::command]
pub async fn push_snapshot(app: AppHandle, png: String) -> bool {
    tauri::async_runtime::spawn_blocking(move || crate::wallpaper::apply_snapshot(&app, &png))
        .await
        .unwrap_or(false)
}

#[tauri::command]
pub fn open_discord() {
    crate::util::open_url(DISCORD_URL);
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayGeometry {
    pub x: i32,
    pub y: i32,
}


#[tauri::command]
pub fn get_overlay_geometry(window: WebviewWindow) -> OverlayGeometry {
    match window.inner_position() {
        Ok(p) => OverlayGeometry { x: p.x, y: p.y },
        Err(_) => OverlayGeometry { x: 0, y: 0 },
    }
}

#[tauri::command]
pub fn win_minimize(window: WebviewWindow) {
    let _ = window.minimize();
}

#[tauri::command]
pub fn win_toggle_maximize(window: WebviewWindow) -> bool {
    if window.is_maximized().unwrap_or(false) {
        let _ = window.unmaximize();
        false
    } else {
        let _ = window.maximize();
        true
    }
}

#[tauri::command]
pub fn win_hide(window: WebviewWindow) {
    let _ = window.hide();
}

#[tauri::command]
pub fn win_start_drag(window: WebviewWindow) {
    let _ = window.start_dragging();
}
