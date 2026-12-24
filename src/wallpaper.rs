//! Album art wallpaper: a full-screen, live lyric window that sits on the
//! desktop layer behind the icons (parented under Explorer's WorkerW), plus a
//! rendered snapshot that becomes the lock screen image and the static desktop
//! wallpaper fallback when Explorer has no WorkerW.

use std::sync::atomic::Ordering;
use std::sync::mpsc::{self, Sender};
use std::sync::OnceLock;
use std::time::Duration;

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::state::{self, AppState, DisplayInfo};

static TX: OnceLock<Sender<AppHandle>> = OnceLock::new();

/// Must match `additionalBrowserArgs` of the main window in tauri.conf.json.
/// WebView2 keeps one environment per profile in a process: a second webview
/// created with different browser args fails with HRESULT 0x8007139F.
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --js-flags=--max-old-space-size=64 --disable-background-networking --disable-component-update --disable-domain-reliability";

/// Starts the wallpaper worker. Window work runs on its own thread so it never
/// blocks the main thread, and bursts of setting changes coalesce. The actual
/// window creation, parenting and watchdog checks run on the main thread.
pub fn init(app: &AppHandle) {
    // Save the user's desktop wallpaper before Stamped can touch it.
    #[cfg(windows)]
    remember_desktop(&app.state::<AppState>().cache_dir);
    let (tx, rx) = mpsc::channel::<AppHandle>();
    let _ = TX.set(tx);
    std::thread::spawn(move || {
        while let Ok(app) = rx.recv() {
            std::thread::sleep(Duration::from_millis(25));
            while rx.try_recv().is_ok() {}
            // Explorer may need a moment before its WorkerW exists.
            for _ in 0..10 {
                if sync_blocking(&app) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(400));
                while rx.try_recv().is_ok() {}
            }
        }
    });

    // Watchdog: put the wallpaper back if Explorer restarts, the display
    // layout changes, or the desktop window gets lost.
    let watch = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(3));
        let need = {
            let handle = watch.clone();
            let (btx, brx) = mpsc::channel::<bool>();
            if watch
                .run_on_main_thread(move || {
                    let _ = btx.send(needs_sync(&handle));
                })
                .is_err()
            {
                break;
            }
            brx.recv_timeout(Duration::from_secs(2)).unwrap_or(false)
        };
        if need {
            sync(&watch);
        }
    });
    sync(app);
}

/// Requests a wallpaper refresh. Existing windows are reused so live edits
/// (style, size, colour) never flash the wallpaper.
pub fn sync(app: &AppHandle) {
    if let Some(tx) = TX.get() {
        let _ = tx.send(app.clone());
    }
}

fn sync_blocking(app: &AppHandle) -> bool {
    let (tx, rx) = mpsc::channel::<bool>();
    let handle = app.clone();
    if app
        .run_on_main_thread(move || {
            let ok = sync_now(&handle);
            let _ = tx.send(ok);
        })
        .is_err()
    {
        return true;
    }
    rx.recv_timeout(Duration::from_secs(5)).unwrap_or(true)
}

/// Appends one line to the wallpaper diagnostic log in the cache folder.
fn wlog(app: &AppHandle, msg: &str) {
    use std::io::Write;
    let state = app.state::<AppState>();
    let _ = std::fs::create_dir_all(&state.cache_dir);
    let path = state.cache_dir.join("wallpaper.log");
    if let Ok(meta) = std::fs::metadata(&path) {
        if meta.len() > 32 * 1024 {
            let _ = std::fs::remove_file(&path);
        }
    }
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
        let ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let _ = writeln!(f, "{ms} {msg}");
    }
}

fn wanted(app: &AppHandle) -> Vec<(String, DisplayInfo)> {
    let state = app.state::<AppState>();
    let (wallpaper, show_lyrics) = state.settings.lock().map(|s| (s.wallpaper, s.show_lyrics)).unwrap_or((false, false));
    if !(wallpaper && show_lyrics) {
        return Vec::new();
    }
    state::displays(app)
        .into_iter()
        .enumerate()
        .filter(|(_, d)| d.enabled)
        .map(|(i, d)| (format!("wallpaper-{i}"), d))
        .collect()
}

/// True when a wanted wallpaper window is missing or lost its desktop parent.
/// Runs on the main thread from the watchdog.
fn needs_sync(app: &AppHandle) -> bool {
    let want = wanted(app);
    if want.is_empty() {
        return false;
    }
    for (label, _) in &want {
        match app.get_webview_window(label) {
            Some(win) => {
                if !is_parented(&win) || !hwnd_alive(&win) {
                    return true;
                }
            }
            None => return true,
        }
    }
    false
}

/// Must run on the main thread. Returns true when the wallpaper is settled
/// (nothing wanted, or every wanted window exists and is parented).
fn sync_now(app: &AppHandle) -> bool {
    #[cfg(windows)]
    {
        let want = wanted(app);
        for (label, win) in app.webview_windows() {
            if label.starts_with("wallpaper-") && !want.iter().any(|(l, _)| *l == label) {
                let _ = win.close();
            }
        }
        if want.is_empty() {
            app.state::<AppState>().wallpaper_parented.store(false, Ordering::SeqCst);
            return true;
        }
        let mut all_ok = true;
        for (label, d) in &want {
            if let Some(win) = app.get_webview_window(label) {
                if !hwnd_alive(&win) {
                    wlog(app, &format!("{label}: window handle is gone, rebuilding"));
                    let _ = win.close();
                    all_ok = false;
                } else if is_parented(&win) {
                    position_child(&win, d);
                } else if parent_to_desktop(app, &win, d) {
                    let _ = win.show();
                } else {
                    all_ok = false;
                }
                continue;
            }
            let built = WebviewWindowBuilder::new(app, label, WebviewUrl::App("wallpaper.html".into()))
                .title("Stamped Wallpaper")
                .decorations(false)
                .transparent(false)
                .shadow(false)
                .always_on_top(false)
                .skip_taskbar(true)
                .resizable(false)
                .focused(false)
                .visible(false)
                .additional_browser_args(BROWSER_ARGS)
                .build();
            match built {
                Ok(win) => {
                    wlog(app, &format!("{label}: built"));
                    if parent_to_desktop(app, &win, d) {
                        let _ = win.show();
                    } else {
                        all_ok = false;
                    }
                }
                Err(e) => {
                    wlog(app, &format!("{label}: build failed: {e}"));
                    all_ok = false;
                }
            }
        }
        let up = want.iter().any(|(l, _)| app.get_webview_window(l).map(|w| is_parented(&w)).unwrap_or(false));
        app.state::<AppState>().wallpaper_parented.store(up, Ordering::SeqCst);
        all_ok
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        true
    }
}

#[cfg(windows)]
fn native_hwnd(win: &tauri::WebviewWindow) -> Option<windows::Win32::Foundation::HWND> {
    // Tauri links a newer `windows` crate than ours; both HWNDs are plain pointers.
    win.hwnd().ok().map(|h| windows::Win32::Foundation::HWND(h.0))
}

#[cfg(windows)]
fn hwnd_alive(win: &tauri::WebviewWindow) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::IsWindow;
    match native_hwnd(win) {
        Some(h) => unsafe { IsWindow(Some(h)).as_bool() },
        None => false,
    }
}

#[cfg(windows)]
fn is_parented(win: &tauri::WebviewWindow) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::GetParent;
    let Some(hwnd) = native_hwnd(win) else { return false };
    unsafe { GetParent(hwnd).map(|h| !h.0.is_null()).unwrap_or(false) }
}

#[cfg(windows)]
fn position_child(win: &tauri::WebviewWindow, d: &DisplayInfo) {
    use windows::Win32::UI::WindowsAndMessaging::GetParent;
    let Some(hwnd) = native_hwnd(win) else { return };
    let Ok(worker) = (unsafe { GetParent(hwnd) }) else { return };
    if worker.0.is_null() {
        return;
    }
    unsafe { place_child(hwnd, worker, d) };
}

#[cfg(windows)]
unsafe fn place_child(hwnd: windows::Win32::Foundation::HWND, worker: windows::Win32::Foundation::HWND, d: &DisplayInfo) {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowRect, SetWindowPos, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOZORDER, SWP_SHOWWINDOW,
    };
    let mut wr = RECT::default();
    let _ = GetWindowRect(worker, &mut wr);
    let _ = SetWindowPos(hwnd, None, d.x - wr.left, d.y - wr.top, d.width as i32, d.height as i32, SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW);
}

#[cfg(windows)]
unsafe fn find_workerw() -> Option<(windows::Win32::Foundation::HWND, bool)> {
    use windows::core::BOOL;
    use windows::core::{w, PCWSTR};
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, FindWindowExW, FindWindowW, SendMessageTimeoutW, SMTO_NORMAL,
    };

    // Ask Explorer to split its desktop host so a WorkerW sits behind the icons.
    let progman = FindWindowW(w!("Progman"), PCWSTR::null()).ok()?;
    let _ = SendMessageTimeoutW(progman, 0x052C, WPARAM(0), LPARAM(0), SMTO_NORMAL, 1000, None);
    std::thread::sleep(std::time::Duration::from_millis(40));

    // Windows 11 24H2+: Explorer keeps SHELLDLL_DefView under Progman and puts
    // the wallpaper surface in a child WorkerW of Progman.
    if let Ok(worker) = FindWindowExW(Some(progman), None, w!("WorkerW"), PCWSTR::null()) {
        if !worker.0.is_null() {
            return Some((worker, false));
        }
    }

    // Classic layout: a top-level window owning SHELLDLL_DefView, with a
    // top-level WorkerW right after it in z-order.
    unsafe extern "system" fn enum_proc(top: HWND, lp: LPARAM) -> BOOL {
        let shell = FindWindowExW(Some(top), None, w!("SHELLDLL_DefView"), PCWSTR::null());
        if shell.is_ok() {
            if let Ok(worker) = FindWindowExW(None, Some(top), w!("WorkerW"), PCWSTR::null()) {
                if !worker.0.is_null() {
                    let out = &mut *(lp.0 as *mut Option<HWND>);
                    *out = Some(worker);
                    return BOOL(0);
                }
            }
        }
        BOOL(1)
    }

    let mut worker: Option<HWND> = None;
    let _ = EnumWindows(Some(enum_proc), LPARAM(&mut worker as *mut Option<HWND> as isize));
    if let Some(w) = worker {
        return Some((w, false));
    }

    // Last resort: parent straight to Progman and sit at the bottom, under the icons.
    Some((progman, true))
}

/// Reparents the window under the desktop's WorkerW and sizes it to the monitor.
/// Returns false when this Explorer session has no WorkerW (the caller then
/// relies on the snapshot fallback instead).
#[cfg(windows)]
fn parent_to_desktop(app: &AppHandle, win: &tauri::WebviewWindow, d: &DisplayInfo) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetParent, SetWindowLongPtrW, ShowWindow, GWL_EXSTYLE, GWL_STYLE,
        SW_SHOWNOACTIVATE, WS_CHILD, WS_EX_APPWINDOW, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_POPUP, WS_VISIBLE,
    };
    let Some(hwnd) = native_hwnd(win) else {
        wlog(app, "parent: no window handle");
        return false;
    };
    unsafe {
        let Some((worker, bottom)) = find_workerw() else {
            wlog(app, "parent: no WorkerW / Progman");
            return false;
        };
        // Turn the top-level window into a non-activating child of WorkerW.
        let style = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
        let style = (style & !WS_POPUP.0) | WS_CHILD.0 | WS_VISIBLE.0;
        SetWindowLongPtrW(hwnd, GWL_STYLE, style as isize);
        let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
        let ex = (ex & !WS_EX_APPWINDOW.0) | WS_EX_NOACTIVATE.0 | WS_EX_TOOLWINDOW.0;
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex as isize);
        if let Err(e) = SetParent(hwnd, Some(worker)) {
            wlog(app, &format!("parent: SetParent failed: {e}"));
            return false;
        }
        if bottom {
            use windows::Win32::UI::WindowsAndMessaging::{
                SetWindowPos, HWND_BOTTOM, SWP_FRAMECHANGED, SWP_NOMOVE, SWP_NOSIZE, SWP_NOACTIVATE,
            };
            let _ = SetWindowPos(
                hwnd,
                Some(HWND_BOTTOM),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
        place_child(hwnd, worker, d);
        let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        wlog(app, &format!("parent: ok worker=0x{:X} bottom={bottom}", worker.0 as isize));
        true
    }
}

#[cfg(not(windows))]
fn parent_to_desktop(_app: &AppHandle, _win: &tauri::WebviewWindow, _d: &DisplayInfo) -> bool {
    false
}

/// Remembers the user's desktop wallpaper once, so it can be put back on exit.
#[cfg(windows)]
fn remember_desktop(dir: &std::path::Path) {
    let store = dir.join("original-wallpaper.txt");
    if store.exists() {
        return;
    }
    if let Some(path) = current_desktop() {
        let lower = path.to_lowercase();
        if !lower.contains("stamped-wallpaper") && !path.trim().is_empty() {
            let _ = std::fs::write(&store, &path);
            wlog_path(&format!("saved original desktop wallpaper: {path}"));
        }
    }
}

#[cfg(windows)]
fn current_desktop() -> Option<String> {
    use windows::Win32::UI::WindowsAndMessaging::{SystemParametersInfoW, SPI_GETDESKWALLPAPER, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS};
    let mut buf = [0u16; 520];
    unsafe {
        SystemParametersInfoW(
            SPI_GETDESKWALLPAPER,
            buf.len() as u32,
            Some(buf.as_mut_ptr() as *mut core::ffi::c_void),
            SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
        )
        .ok()?;
    }
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let s = String::from_utf16_lossy(&buf[..end]);
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

/// Puts the desktop wallpaper back to what it was before Stamped started.
pub fn restore_desktop(app: &AppHandle) {
    #[cfg(windows)]
    {
        let state = app.state::<AppState>();
        let store = state.cache_dir.join("original-wallpaper.txt");
        if let Ok(saved) = std::fs::read_to_string(&store) {
            let saved = saved.trim().to_string();
            if !saved.is_empty() && std::path::Path::new(&saved).exists() {
                let ok = set_desktop(std::path::Path::new(&saved));
                wlog_path(&format!("restored original desktop wallpaper ({ok}): {saved}"));
            }
            let _ = std::fs::remove_file(&store);
        }
    }
    #[cfg(not(windows))]
    {
        let _ = app;
    }
}

fn wlog_path(msg: &str) {
    if let Ok(dir) = std::env::var("LOCALAPPDATA") {
        let path = std::path::Path::new(&dir).join("Stamped").join("wallpaper.log");
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
            use std::io::Write;
            let ms = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0);
            let _ = writeln!(f, "{ms} {msg}");
        }
    }
}

/// Saves a rendered wallpaper frame and applies it to the lock screen and, when
/// the live wallpaper window is not parented under WorkerW, the desktop itself.
pub fn apply_snapshot(app: &AppHandle, png_data_url: &str) -> bool {
    let Some(bytes) = crate::util::decode_data_url(png_data_url) else { return false };
    if bytes.len() < 64 {
        return false;
    }
    let state = app.state::<AppState>();
    let dir = state.cache_dir.clone();
    let _ = std::fs::create_dir_all(&dir);
    #[cfg(windows)]
    remember_desktop(&dir);
    // The UI sends JPEG now (much faster to encode and pass over IPC than PNG).
    let (ext, other) = if png_data_url.starts_with("data:image/jpeg") { ("jpg", "png") } else { ("png", "jpg") };
    let png_path = dir.join(format!("stamped-wallpaper.{ext}"));
    if std::fs::write(&png_path, &bytes).is_err() {
        return false;
    }
    let _ = std::fs::remove_file(dir.join(format!("stamped-wallpaper.{other}")));
    let mut ok = false;
    #[cfg(windows)]
    {
        ok |= apply_lock(&png_path);
        let parented = state.wallpaper_parented.load(Ordering::SeqCst);
        if !parented {
            ok |= set_desktop(&png_path);
        }
    }
    #[cfg(target_os = "macos")]
    {
        ok |= set_desktop(&png_path);
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = &png_path;
    }
    ok
}

#[cfg(windows)]
fn apply_lock(path: &std::path::Path) -> bool {
    use windows::core::HSTRING;
    use windows::Storage::StorageFile;
    use windows::System::UserProfile::LockScreen;
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    let wide = HSTRING::from(path.to_string_lossy().as_ref());
    let Ok(file) = StorageFile::GetFileFromPathAsync(&wide).and_then(|op| op.get()) else { return false };
    LockScreen::SetImageFileAsync(&file).and_then(|op| op.get()).is_ok()
}

#[cfg(windows)]
fn set_desktop(path: &std::path::Path) -> bool {
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPI_SETDESKWALLPAPER, SPIF_SENDWININICHANGE, SPIF_UPDATEINIFILE,
    };
    let mut wide: Vec<u16> = path.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
    unsafe {
        SystemParametersInfoW(
            SPI_SETDESKWALLPAPER,
            0,
            Some(wide.as_mut_ptr() as *mut core::ffi::c_void),
            SPIF_UPDATEINIFILE | SPIF_SENDWININICHANGE,
        )
        .is_ok()
    }
}

#[cfg(target_os = "macos")]
fn set_desktop(path: &std::path::Path) -> bool {
    let script = format!(
        "tell application \"System Events\" to set picture of every desktop to POSIX file \"{}\"",
        path.display()
    );
    std::process::Command::new("osascript").arg("-e").arg(script).status().map(|s| s.success()).unwrap_or(false)
}
