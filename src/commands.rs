use std::sync::atomic::Ordering;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

use crate::player::PlayerState;
use crate::settings::{Settings, SettingsPatch};
use crate::state::{self, AppState, Artwork, DisplayInfo};

pub const DISCORD_URL: &str = "https://discord.gg/dyhF7492h2";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BootState {
    pub settings: Settings,
    pub platform: &'static str,
    pub displays: Vec<DisplayInfo>,
    pub player: PlayerState,
    pub version: String,
    pub discord_url: &'static str,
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
        version: state.version.clone(),
        discord_url: DISCORD_URL,
    }
}

#[tauri::command]
pub async fn update_settings(app: AppHandle, patch: SettingsPatch) -> Settings {
    state::apply_patch(&app, patch)
}

/// Steps the lyric shift by 0.1 s per nudge.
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

/// The cover art of the current song, if one has been loaded yet.
#[tauri::command]
pub fn get_artwork(app: AppHandle) -> Option<Artwork> {
    app.state::<AppState>().art.lock().ok().and_then(|g| g.clone())
}

/// Receives a rendered wallpaper frame (blurred cover, centred art, lyrics) for
/// the lock screen and the static desktop fallback.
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

/// The window's origin in physical screen pixels.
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
