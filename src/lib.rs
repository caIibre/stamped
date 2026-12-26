pub mod ambient;
pub mod catalog;
pub mod commands;
pub mod fonts;
pub mod lyrics;
pub mod perf;
pub mod player;
pub mod power;
pub mod settings;
pub mod state;
pub mod tray;
pub mod util;
pub mod wallpaper;

use std::sync::atomic::Ordering;
use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_state = state::AppState::init(app.handle())?;
            app.manage(app_state);
            wallpaper::init(app.handle());
            ambient::init(app.handle());
            tray::build(app.handle())?;
            let handle = app.handle().clone();
            std::thread::spawn(move || player::run_loop(handle));
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    let state = window.state::<state::AppState>();
                    if !state.quit.load(Ordering::SeqCst) {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_boot_state,
            commands::update_settings,
            commands::nudge_shift,
            commands::refresh_player,
            commands::get_player_state,
            commands::list_displays,
            commands::get_overlay_geometry,
            commands::get_artwork,
            commands::push_snapshot,
            commands::provider_installed,
            commands::open_provider_install,
            commands::perf_stats,
            commands::open_discord,
            commands::win_minimize,
            commands::win_toggle_maximize,
            commands::win_hide,
            commands::win_start_drag,
            fonts::save_custom_font,
            fonts::import_font_url,
            fonts::get_custom_fonts,
            fonts::delete_custom_font,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Stamped")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                wallpaper::restore_all(app);
            }
        });
}
