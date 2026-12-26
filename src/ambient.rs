

use tauri::{AppHandle, Manager};

pub fn init(app: &AppHandle) {
    sync(app);
}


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
