use tauri::menu::{CheckMenuItemBuilder, Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};

use crate::catalog;
use crate::settings::SettingsPatch;
use crate::state::{self, AppState};

pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let menu = build_menu(app)?;
    let icon = app.default_window_icon().cloned();
    let mut builder = TrayIconBuilder::with_id("stamped-tray")
        .tooltip("Stamped — synced lyrics stamped to your wallpaper")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(on_menu_event)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = icon {
        builder = builder.icon(icon);
    }
    builder.build(app)?;
    Ok(())
}

pub fn rebuild(app: &AppHandle) {
    if let (Some(tray), Ok(menu)) = (app.tray_by_id("stamped-tray"), build_menu(app)) {
        let _ = tray.set_menu(Some(menu));
    }
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let state = app.state::<AppState>();
    let settings = state.settings.lock().map(|s| s.clone()).unwrap_or_default();

    let mut menu = MenuBuilder::new(app)
        .item(&MenuItemBuilder::with_id("open", "Open Stamped").build(app)?)
        .separator();

    for id in &settings.pinned {
        if let Some(name) = catalog::style_name(id) {
            let item = CheckMenuItemBuilder::with_id(format!("style:{id}"), name)
                .checked(settings.style == *id)
                .build(app)?;
            menu = menu.item(&item);
        }
    }
    if settings.pinned.is_empty() {
        let hint = MenuItemBuilder::with_id("pin_hint", "Pin styles in Stamped to switch from here")
            .enabled(false)
            .build(app)?;
        menu = menu.item(&hint);
    }
    menu = menu.separator();

    let keep = CheckMenuItemBuilder::with_id("toggle:keep_awake", "Keep Screen Awake")
        .checked(settings.keep_awake)
        .build(app)?;
    let wallpaper = CheckMenuItemBuilder::with_id("toggle:wallpaper", "Album Art Wallpaper")
        .checked(settings.wallpaper)
        .build(app)?;
    let ambient = CheckMenuItemBuilder::with_id("toggle:ambient", "Lumen")
        .checked(settings.ambient)
        .build(app)?;

    let size_sub = SubmenuBuilder::new(app, "Text Size")
        .item(&MenuItemBuilder::with_id("size_up", "Larger").build(app)?)
        .item(&MenuItemBuilder::with_id("size_down", "Smaller").build(app)?)
        .item(&MenuItemBuilder::with_id("size_reset", "Reset").build(app)?)
        .build()?;

    let mut display_sub = SubmenuBuilder::new(app, "Displays");
    for d in state::displays(app) {
        let item = CheckMenuItemBuilder::with_id(format!("display:{}", d.key), &d.name)
            .checked(d.enabled)
            .build(app)?;
        display_sub = display_sub.item(&item);
    }
    let display_sub = display_sub.build()?;

    menu = menu
        .item(&keep)
        .item(&wallpaper)
        .item(&ambient)
        .item(&size_sub)
        .item(&display_sub)
        .separator()
        .item(&MenuItemBuilder::with_id("discord", "Join the Discord").build(app)?)
        .item(&MenuItemBuilder::with_id("quit", "Quit Stamped").build(app)?);

    menu.build()
}

fn show_main(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn on_menu_event(app: &AppHandle, event: tauri::menu::MenuEvent) {
    let id = event.id().as_ref().to_string();
    let state = app.state::<AppState>();
    let current = state.settings.lock().map(|s| s.clone()).unwrap_or_default();

    if id == "open" {
        show_main(app);
    } else if id == "quit" {
        state.quit.store(true, std::sync::atomic::Ordering::SeqCst);
        app.exit(0);
    } else if id == "discord" {
        crate::util::open_url(crate::commands::DISCORD_URL);
    } else if let Some(style_id) = id.strip_prefix("style:") {
        state::apply_patch(app, SettingsPatch { style: Some(style_id.to_string()), ..Default::default() });
    } else if id == "toggle:keep_awake" {
        state::apply_patch(app, SettingsPatch { keep_awake: Some(!current.keep_awake), ..Default::default() });
    } else if id == "toggle:wallpaper" {
        state::apply_patch(app, SettingsPatch { wallpaper: Some(!current.wallpaper), ..Default::default() });
    } else if id == "toggle:ambient" {
        state::apply_patch(app, SettingsPatch { ambient: Some(!current.ambient), ..Default::default() });
    } else if id == "size_up" {
        let size = (current.size + 0.05).min(2.0);
        state::apply_patch(app, SettingsPatch { size: Some(size), ..Default::default() });
    } else if id == "size_down" {
        let size = (current.size - 0.05).max(0.6);
        state::apply_patch(app, SettingsPatch { size: Some(size), ..Default::default() });
    } else if id == "size_reset" {
        state::apply_patch(app, SettingsPatch { size: Some(1.0), ..Default::default() });
    } else if let Some(key) = id.strip_prefix("display:") {
        let enabled: Vec<String> = state::displays(app)
            .into_iter()
            .filter(|d| if d.key == key { !d.enabled } else { d.enabled })
            .map(|d| d.key)
            .collect();
        state::apply_patch(app, SettingsPatch { show_on: Some(enabled), ..Default::default() });
    }
}
