

use std::sync::atomic::Ordering;
use std::sync::mpsc::{self, Sender};
use std::sync::OnceLock;
use std::time::Duration;

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::state::{self, AppState, DisplayInfo};

static TX: OnceLock<Sender<AppHandle>> = OnceLock::new();


const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --js-flags=--max-old-space-size=64 --disable-background-networking --disable-component-update --disable-domain-reliability";


pub fn init(app: &AppHandle) {


    #[cfg(windows)]
    {
        let cache = app.state::<AppState>().cache_dir.clone();
        remember_desktop(&cache);
        remember_lock(&cache);
        spawn_shutdown_hook(cache);
    }
    let (tx, rx) = mpsc::channel::<AppHandle>();
    let _ = TX.set(tx);
    std::thread::spawn(move || {
        while let Ok(app) = rx.recv() {
            std::thread::sleep(Duration::from_millis(25));
            while rx.try_recv().is_ok() {}

            for _ in 0..10 {
                if sync_blocking(&app) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(400));
                while rx.try_recv().is_ok() {}
            }
        }
    });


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
    // TEMP-VIZTEST: spawn wallpaper while idle for testing
    if false && state.song_idle.load(Ordering::SeqCst) {
        return Vec::new();
    }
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


fn sync_now(app: &AppHandle) -> bool {
    #[cfg(windows)]
    {
        let want = wanted(app);
        let mut had = false;
        for (label, win) in app.webview_windows() {
            if label.starts_with("wallpaper-") && !want.iter().any(|(l, _)| *l == label) {
                had = true;
                let _ = win.close();
            }
        }
        if want.is_empty() {
            let state = app.state::<AppState>();
            let was = state.wallpaper_parented.swap(false, Ordering::SeqCst);
            if had || was {
                restore_session(&state.cache_dir);
            }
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


    let progman = FindWindowW(w!("Progman"), PCWSTR::null()).ok()?;
    let _ = SendMessageTimeoutW(progman, 0x052C, WPARAM(0), LPARAM(0), SMTO_NORMAL, 1000, None);
    std::thread::sleep(std::time::Duration::from_millis(40));


    if let Ok(worker) = FindWindowExW(Some(progman), None, w!("WorkerW"), PCWSTR::null()) {
        if !worker.0.is_null() {
            return Some((worker, false));
        }
    }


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


    Some((progman, true))
}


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


#[cfg(windows)]
fn remember_desktop(dir: &std::path::Path) {
    let store = dir.join("original-wallpaper.txt");
    if let Some(path) = current_desktop() {
        let lower = path.to_lowercase();
        if !lower.contains("stamped-wallpaper") && !path.trim().is_empty() {
            let prev = std::fs::read_to_string(&store).ok();
            if prev.as_deref().map(|p| p.trim()) != Some(path.as_str()) {
                let _ = std::fs::write(&store, &path);
                wlog_path(&format!("saved original desktop wallpaper: {path}"));
            }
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


#[cfg(windows)]
fn restore_desktop_dir(dir: &std::path::Path) {
    let store = dir.join("original-wallpaper.txt");
    if let Ok(saved) = std::fs::read_to_string(&store) {
        let saved = saved.trim().to_string();
        if !saved.is_empty() && std::path::Path::new(&saved).exists() {
            let ok = set_desktop(std::path::Path::new(&saved));
            wlog_path(&format!("restored original desktop wallpaper ({ok}): {saved}"));
        }
    }
}


#[cfg(windows)]
fn read_lock_image() -> Option<Vec<u8>> {
    use windows::Storage::Streams::DataReader;
    use windows::System::UserProfile::LockScreen;
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    let stream = LockScreen::GetImageStream().ok()?;
    let size = stream.Size().ok()?;
    if size == 0 || size > 30_000_000 {
        return None;
    }
    let input = stream.GetInputStreamAt(0).ok()?;
    let reader = DataReader::CreateDataReader(&input).ok()?;
    reader.LoadAsync(size as u32).ok()?.get().ok()?;
    let mut buf = vec![0u8; size as usize];
    reader.ReadBytes(&mut buf).ok()?;
    Some(buf)
}


#[cfg(windows)]
fn remember_lock(dir: &std::path::Path) {
    let jpg = dir.join("original-lockscreen.jpg");
    let png = dir.join("original-lockscreen.png");
    let none = dir.join("original-lockscreen.none");
    if jpg.exists() || png.exists() || none.exists() {
        return;
    }
    let _ = std::fs::create_dir_all(dir);
    let Some(cur) = read_lock_image() else {
        let _ = std::fs::write(&none, "default");
        wlog_path("lock screen has no custom image; marked default");
        return;
    };
    let ext = if cur.starts_with(&[0x89, b'P', b'N', b'G']) { "png" } else { "jpg" };
    let path = dir.join(format!("original-lockscreen.{ext}"));
    if std::fs::write(&path, &cur).is_ok() {
        wlog_path(&format!("saved original lock screen image ({} bytes)", cur.len()));
    }
}


#[cfg(windows)]
fn default_lock_image() -> Option<std::path::PathBuf> {
    let root = std::env::var_os("SystemRoot")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::path::PathBuf::from("C:\\Windows"));
    for name in ["img100.jpg", "img105.jpg", "img103.jpg"] {
        let p = root.join("Web").join("Screen").join(name);
        if p.is_file() {
            return Some(p);
        }
    }
    None
}


#[cfg(windows)]
fn restore_lock(dir: &std::path::Path) -> bool {
    for (name, is_png) in [("original-lockscreen.jpg", false), ("original-lockscreen.png", true)] {
        let p = dir.join(name);
        if p.is_file() {
            let _ = is_png;
            let ok = apply_lock(&p);
            wlog_path(&format!("restored original lock screen image ({ok}): {}", p.display()));
            return ok;
        }
    }
    if dir.join("original-lockscreen.none").exists() {
        if let Some(def) = default_lock_image() {
            let ok = apply_lock(&def);
            wlog_path(&format!("restored default lock screen image ({ok}): {}", def.display()));
            return ok;
        }
    }
    false
}


#[cfg(windows)]
fn reapply_after_resume(dir: &std::path::Path) {
    let snap = ["stamped-wallpaper.jpg", "stamped-wallpaper.png"]
        .iter()
        .map(|n| dir.join(n))
        .find(|p| p.is_file());
    let Some(snap) = snap else { return };
    let ok = apply_lock(&snap);
    wlog_path(&format!("re-applied lock screen after resume ({ok})"));
}


#[cfg(windows)]
fn restore_session(dir: &std::path::Path) {
    restore_desktop_dir(dir);
    restore_lock(dir);
}


pub fn restore_all(app: &AppHandle) {
    #[cfg(windows)]
    {
        let state = app.state::<AppState>();
        restore_session(&state.cache_dir);
    }
    #[cfg(not(windows))]
    {
        let _ = app;
    }
}


#[cfg(windows)]
fn spawn_shutdown_hook(cache_dir: std::path::PathBuf) {
    static CACHE: OnceLock<std::path::PathBuf> = OnceLock::new();
    let _ = CACHE.set(cache_dir);
    std::thread::spawn(|| {
        use windows::core::PCWSTR;
        use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
        use windows::Win32::System::LibraryLoader::GetModuleHandleW;
        use windows::Win32::UI::WindowsAndMessaging::{
            CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, RegisterClassW, TranslateMessage, MSG,
            WINDOW_EX_STYLE, WINDOW_STYLE, WNDCLASSW,
        };
        const WM_QUERYENDSESSION: u32 = 0x0011;
        const WM_ENDSESSION: u32 = 0x0016;
        const WM_POWERBROADCAST: u32 = 0x0218;
        const PBT_APMRESUMESUSPEND: usize = 0x7;
        const PBT_APMRESUMEAUTOMATIC: usize = 0x12;

        unsafe extern "system" fn wndproc(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
            match msg {
                WM_QUERYENDSESSION => {
                    if let Some(dir) = CACHE.get() {
                        restore_session(dir);
                    }
                    return LRESULT(1);
                }
                WM_ENDSESSION => {
                    if wp.0 != 0 {
                        if let Some(dir) = CACHE.get() {
                            restore_session(dir);
                        }
                    }
                    return LRESULT(0);
                }
                WM_POWERBROADCAST => {
                    if wp.0 == PBT_APMRESUMEAUTOMATIC || wp.0 == PBT_APMRESUMESUSPEND {
                        if let Some(dir) = CACHE.get() {
                            let dir = dir.clone();
                            std::thread::spawn(move || {
                                std::thread::sleep(Duration::from_millis(1800));
                                reapply_after_resume(&dir);
                            });
                        }
                    }
                    return LRESULT(1);
                }
                _ => {}
            }
            DefWindowProcW(hwnd, msg, wp, lp)
        }

        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let hinst = GetModuleHandleW(None).unwrap_or_default();
            let class_name = windows::core::w!("StampedPowerWindow");
            let wc = WNDCLASSW {
                lpfnWndProc: Some(wndproc),
                hInstance: windows::Win32::Foundation::HINSTANCE(hinst.0),
                lpszClassName: class_name,
                ..Default::default()
            };
            RegisterClassW(&wc);
            let created = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                class_name,
                PCWSTR::null(),
                WINDOW_STYLE(0),
                0,
                0,
                0,
                0,
                None,
                None,
                Some(windows::Win32::Foundation::HINSTANCE(hinst.0)),
                None,
            );
            if let Ok(_hwnd) = created {
                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            }
        }
    });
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


pub fn apply_snapshot(app: &AppHandle, png_data_url: &str) -> bool {
    let Some(bytes) = crate::util::decode_data_url(png_data_url) else { return false };
    if bytes.len() < 64 {
        return false;
    }
    let state = app.state::<AppState>();
    if state.song_idle.load(Ordering::SeqCst) {
        return false;
    }
    let dir = state.cache_dir.clone();
    let _ = std::fs::create_dir_all(&dir);
    #[cfg(windows)]
    {
        remember_desktop(&dir);
        remember_lock(&dir);
    }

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
