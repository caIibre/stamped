//! Lumen ambient light. The glow is rendered inside the wallpaper page (an
//! edge glow on the desktop layer), so it sits behind every app window and
//! costs no extra webview. This module only cleans up the old always-on-top
//! ambient windows from earlier versions.

use tauri::{AppHandle, Manager};

pub fn init(app: &AppHandle) {
    sync(app);
}

/// Closes any leftover always-on-top ambient windows.
pub fn sync(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        for (label, win) in handle.webview_windows() {
            if label.starts_with("ambient-") {
                let _ = win.close();
            }
        }
    });
}
