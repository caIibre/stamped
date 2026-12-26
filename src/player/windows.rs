use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession, GlobalSystemMediaTransportControlsSessionManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus,
};
use windows::Storage::Streams::DataReader;

use super::{Installed, RawNow, RawTrack};

fn is_spotify(app_id: &str) -> bool {
    let lower = app_id.to_lowercase();
    lower.contains("spotify")
        || lower.contains("zspotify")
        || lower.contains("spotify\\music")
        || lower.contains("music\\spotify")
        || lower.contains("com\\spotify")
        || lower.contains("ms-spotify")
}

fn is_apple_music(app_id: &str) -> bool {
    let lower = app_id.to_lowercase();
    lower.contains("applemusic")
        || lower.contains("itunes")
        || lower.contains("apple music")
        || lower.contains("com\\apple-music")
        || lower.contains("itunes\\music")
}


fn is_liner(app_id: &str) -> bool {
    let raw = app_id.trim().trim_matches('"');
    let lower = raw.to_lowercase();
    if lower.is_empty() {
        return false;
    }

    if lower.contains("spliner")
        || lower.contains("calibre")
        || lower.contains("caliber")
        || lower.contains("koodo")
    {
        return false;
    }


    if let Some(rest) = lower.strip_prefix("electron.app.") {
        if rest == "liner"
            || rest == "liner staging"
            || rest == "liner-staging"
            || rest == "liner_staging"
            || rest.starts_with("liner ")
            || rest.starts_with("liner-")
            || rest.starts_with("liner_")
        {
            return true;
        }
    }


    if lower.starts_with("com.hkamori.liner")
        || lower.contains("hkamori.liner")
        || lower.contains("tryliner")
        || lower.contains("@liner/client")
    {
        return true;
    }


    let leaf = raw
        .rsplit(|c| c == '\\' || c == '/')
        .next()
        .unwrap_or(raw)
        .trim()
        .trim_matches('"')
        .to_lowercase();
    let stem = leaf
        .strip_suffix(".exe")
        .or_else(|| leaf.strip_suffix(".app"))
        .unwrap_or(&leaf);
    matches!(
        stem,
        "liner" | "liner staging" | "liner-staging" | "liner_staging" | "liner music player"
    )
}

fn source_for(app_id: &str) -> Option<&'static str> {
    if is_spotify(app_id) {
        Some("spotify")
    } else if is_apple_music(app_id) {
        Some("apple")
    } else if is_liner(app_id) {
        Some("liner")
    } else {
        None
    }
}


static RUNNING: Mutex<[bool; 3]> = Mutex::new([false, false, false]);

fn env_dir(key: &str) -> Option<PathBuf> {
    std::env::var_os(key).map(PathBuf::from)
}

fn any_file(paths: &[PathBuf]) -> bool {
    paths.iter().any(|p| p.is_file())
}

fn scan_start_menu(names: &[&str]) -> bool {
    fn walk(dir: &Path, depth: u8, names: &[&str]) -> bool {
        let Ok(rd) = std::fs::read_dir(dir) else { return false };
        for entry in rd.flatten() {
            let path = entry.path();
            if path.is_dir() {
                if depth > 0 && walk(&path, depth - 1, names) {
                    return true;
                }
            } else if path.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("lnk")).unwrap_or(false) {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    let lower = stem.to_lowercase();
                    if names.iter().any(|n| lower == *n || lower.starts_with(&format!("{n} "))) {
                        return true;
                    }
                }
            }
        }
        false
    }
    let Some(base) = env_dir("APPDATA").map(|p| p.join("Microsoft").join("Windows").join("Start Menu").join("Programs")) else {
        return false;
    };
    walk(&base, 3, names)
}


fn store_package(names: &[&str]) -> bool {
    let Some(dir) = env_dir("LOCALAPPDATA").map(|p| p.join("Packages")) else { return false };
    let Ok(rd) = std::fs::read_dir(dir) else { return false };
    for entry in rd.flatten() {
        let name = entry.file_name().to_string_lossy().to_lowercase();
        if names.iter().any(|n| name.starts_with(&n.to_lowercase())) {
            return true;
        }
    }
    false
}


pub fn installed() -> Installed {
    let appdata = env_dir("APPDATA");
    let local = env_dir("LOCALAPPDATA");
    let pf = env_dir("PROGRAMFILES");
    let pf86 = env_dir("PROGRAMFILES(X86)");

    let mut spotify_paths: Vec<PathBuf> = vec![];
    if let Some(a) = &appdata {
        spotify_paths.push(a.join("Spotify").join("Spotify.exe"));
    }
    if let Some(l) = &local {
        spotify_paths.push(l.join("Programs").join("Spotify").join("Spotify.exe"));
        spotify_paths.push(l.join("Microsoft").join("WindowsApps").join("Spotify.exe"));
    }
    if let Some(p) = &pf {
        spotify_paths.push(p.join("WindowsApps").join("Spotify.exe"));
    }

    let spotify = any_file(&spotify_paths)
        || store_package(&["SpotifyAB.SpotifyMusic"])
        || scan_start_menu(&["spotify"]);

    let mut apple_paths: Vec<PathBuf> = vec![];
    if let Some(p) = &pf {
        apple_paths.push(p.join("iTunes").join("iTunes.exe"));
        apple_paths.push(p.join("Apple").join("Music").join("Music.exe"));
    }
    if let Some(p) = &pf86 {
        apple_paths.push(p.join("iTunes").join("iTunes.exe"));
    }
    if let Some(l) = &local {
        apple_paths.push(l.join("Programs").join("Apple Music").join("Apple Music.exe"));
        apple_paths.push(l.join("Microsoft").join("WindowsApps").join("AppleMusic.exe"));
    }
    let apple = any_file(&apple_paths)
        || store_package(&["AppleInc.AppleMusicWin", "AppleInc.iTunes", "AppleInc.AppleMusic"])
        || scan_start_menu(&["apple music", "itunes"]);

    let mut liner_paths: Vec<PathBuf> = vec![];
    if let Some(l) = &local {
        liner_paths.push(l.join("Programs").join("Liner").join("Liner.exe"));
        liner_paths.push(l.join("Programs").join("Liner Staging").join("Liner.exe"));
        liner_paths.push(l.join("Programs").join("liner").join("Liner.exe"));
        liner_paths.push(l.join("Programs").join("Liner").join("Liner Staging.exe"));
    }
    if let Some(p) = &pf {
        liner_paths.push(p.join("Liner").join("Liner.exe"));
    }
    let liner = any_file(&liner_paths) || scan_start_menu(&["liner"]);

    let running = RUNNING.lock().map(|g| *g).unwrap_or([false; 3]);
    Installed {
        spotify: spotify || running[0],
        apple: apple || running[1],
        liner: liner || running[2],
    }
}


fn filetime_now() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    const EPOCH_DIFF: i64 = 116_444_736_000_000_000;
    match SystemTime::now().duration_since(UNIX_EPOCH) {
        Ok(d) => EPOCH_DIFF + (d.as_nanos() / 100) as i64,
        Err(_) => EPOCH_DIFF,
    }
}

thread_local! {
    static MANAGER: RefCell<Option<(GlobalSystemMediaTransportControlsSessionManager, Instant)>> = const { RefCell::new(None) };
    static META: RefCell<Vec<(String, Meta, Instant)>> = const { RefCell::new(Vec::new()) };
    static STATUS: RefCell<Vec<(String, bool, Instant)>> = const { RefCell::new(Vec::new()) };
    static TIMELINE: RefCell<Vec<(String, u64, u64, u64, Instant)>> = const { RefCell::new(Vec::new()) };
}

#[derive(Clone, Default)]
struct Meta {
    title: String,
    artist: String,
    album: String,
}


const MANAGER_TTL: Duration = Duration::from_secs(6);

fn manager() -> Option<GlobalSystemMediaTransportControlsSessionManager> {
    MANAGER.with(|cell| {
        let mut slot = cell.borrow_mut();
        let now = Instant::now();
        if let Some((m, at)) = slot.as_ref() {
            if now.duration_since(*at) < MANAGER_TTL {
                return Some(m.clone());
            }
        }
        match GlobalSystemMediaTransportControlsSessionManager::RequestAsync().ok().and_then(|op| op.get().ok()) {
            Some(m) => {
                *slot = Some((m.clone(), now));
                Some(m)
            }
            None => slot.as_ref().map(|(m, _)| m.clone()),
        }
    })
}

fn invalidate_manager() {
    MANAGER.with(|cell| {
        cell.borrow_mut().take();
    });
}

fn status_playing(session: &GlobalSystemMediaTransportControlsSession, app_id: &str) -> bool {
    let now = Instant::now();
    match session.GetPlaybackInfo().and_then(|info| info.PlaybackStatus()) {
        Ok(status) => {
            let playing = status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing;
            STATUS.with(|cell| {
                let mut list = cell.borrow_mut();
                list.retain(|(id, _, _)| id != app_id);
                list.push((app_id.to_string(), playing, now));
            });
            playing
        }
        Err(_) => STATUS.with(|cell| {
            cell.borrow()
                .iter()
                .find(|(id, _, at)| id == app_id && now.duration_since(*at) < Duration::from_secs(12))
                .map(|(_, p, _)| *p)
                .unwrap_or(false)
        }),
    }
}

const META_TTL: Duration = Duration::from_millis(280);

fn meta_for(session: &GlobalSystemMediaTransportControlsSession, app_id: &str) -> Option<Meta> {
    let now = Instant::now();
    let cached = META.with(|cell| {
        cell.borrow()
            .iter()
            .find(|(id, _, at)| id == app_id && now.duration_since(*at) < META_TTL)
            .map(|(_, m, _)| m.clone())
    });
    if let Some(m) = cached {
        return Some(m);
    }
    let previous = META.with(|cell| cell.borrow().iter().find(|(id, _, _)| id == app_id).map(|(_, m, _)| m.clone()));
    let fetched = session.TryGetMediaPropertiesAsync().ok().and_then(|op| op.get().ok()).map(|props| Meta {
        title: props.Title().map(|s| s.to_string()).unwrap_or_default(),
        artist: props.Artist().map(|s| s.to_string()).unwrap_or_default(),
        album: props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default(),
    });
    let Some(m) = fetched else {
        return previous;
    };
    if m.title.trim().is_empty() {
        return previous.filter(|p| !p.title.trim().is_empty());
    }
    META.with(|cell| {
        let mut list = cell.borrow_mut();
        list.retain(|(id, _, _)| id != app_id);
        list.push((app_id.to_string(), m.clone(), now));
    });
    Some(m)
}


pub fn poll(provider: &str) -> RawNow {
    let mut out = RawNow::default();
    let Some(mgr) = manager() else {
        return out;
    };
    let sessions = match mgr.GetSessions() {
        Ok(s) => s,
        Err(_) => {
            invalidate_manager();
            let Some(fresh) = manager() else {
                return out;
            };
            match fresh.GetSessions() {
                Ok(s) => s,
                Err(_) => return out,
            }
        }
    };
    let count = sessions.Size().unwrap_or(0);
    let mut candidates: Vec<(u8, RawTrack)> = Vec::new();
    let mut running = [false; 3];

    for i in 0..count {
        let Ok(session) = sessions.GetAt(i) else { continue };
        let Ok(app_id) = session.SourceAppUserModelId() else { continue };
        let app_id = app_id.to_string();
        let Some(source) = source_for(&app_id) else { continue };
        match source {
            "spotify" => {
                out.spotify_open = true;
                running[0] = true;
            }
            "apple" => {
                out.apple_open = true;
                running[1] = true;
            }
            "liner" => {
                out.liner_open = true;
                running[2] = true;
            }
            _ => {}
        }
        if provider != "auto" && provider != source {
            continue;
        }

        let Some(meta) = meta_for(&session, &app_id) else { continue };
        let title = meta.title.trim().to_string();
        let artist = meta.artist.trim().to_string();
        if title.is_empty() {
            continue;
        }
        let playing = status_playing(&session, &app_id);
        let (position_ms, duration_ms, age_ms) = match session.GetTimelineProperties() {
            Ok(tl) => {
                let pos = tl.Position().map(|t| t.Duration.max(0) as u64 / 10_000).unwrap_or(0);
                let end = tl.EndTime().map(|t| t.Duration.max(0) as u64 / 10_000).unwrap_or(0);


                let mut age = 0u64;
                if playing {
                    if let Ok(updated) = tl.LastUpdatedTime() {
                        let delta = filetime_now().saturating_sub(updated.UniversalTime);
                        if delta > 0 {
                            age = (delta as u64 / 10_000).min(8_000);
                        }
                    }
                }
                if end > 0 || pos > 0 {
                    TIMELINE.with(|cell| {
                        let mut list = cell.borrow_mut();
                        list.retain(|(id, _, _, _, _)| id != &app_id);
                        list.push((app_id.clone(), pos, end, age, Instant::now()));
                    });
                }
                (pos, end, age)
            }
            Err(_) => TIMELINE.with(|cell| {
                cell.borrow()
                    .iter()
                    .find(|(id, _, _, _, at)| id == &app_id && at.elapsed() < Duration::from_secs(15))
                    .map(|(_, pos, end, stored_age, at)| (*pos, *end, (stored_age + at.elapsed().as_millis() as u64).min(8_000)))
                    .unwrap_or((0, 0, 0))
            }),
        };
        candidates.push((
            if playing { 0 } else { 1 },
            RawTrack {
                source,
                title,
                artist,
                album: meta.album.trim().to_string(),
                duration_ms,
                position_ms,
                updated_age_ms: age_ms,
                playing,
                art_url: None,
            },
        ));
    }

    if let Ok(mut g) = RUNNING.lock() {
        *g = running;
    }
    candidates.sort_by_key(|(rank, _)| *rank);
    out.active = candidates.into_iter().next().map(|(_, t)| t);
    out
}

fn normalize(s: &str) -> String {
    s.trim().to_lowercase()
}

fn title_matches(meta: &str, want: &str) -> bool {
    let (a, b) = (normalize(meta), normalize(want));
    if a.is_empty() || b.is_empty() {
        return false;
    }
    a == b || a.contains(&b) || b.contains(&a)
}

fn artist_matches(meta: &str, want: &str) -> bool {
    let (a, b) = (normalize(meta), normalize(want));
    if a.is_empty() || b.is_empty() {
        return false;
    }
    a == b || a.contains(&b) || b.contains(&a)
}


pub fn fetch_artwork(track: &RawTrack) -> Option<Vec<u8>> {
    let manager = manager()?;
    let sessions = manager.GetSessions().ok()?;
    let count = sessions.Size().ok()?;
    let mut picked: Vec<(u8, GlobalSystemMediaTransportControlsSession)> = Vec::new();
    for i in 0..count {
        let Ok(session) = sessions.GetAt(i) else { continue };
        let Ok(app_id) = session.SourceAppUserModelId() else { continue };
        let app_id = app_id.to_string();
        let Some(source) = source_for(&app_id) else { continue };
        if source != track.source {
            continue;
        }
        let Some(meta) = meta_for(&session, &app_id) else { continue };
        if !title_matches(&meta.title, &track.title) {
            continue;
        }
        let artist_ok = artist_matches(&meta.artist, &track.artist);
        let rank = if artist_ok { 0u8 } else { 2u8 } + if status_playing(&session, &app_id) { 0 } else { 1 };
        picked.push((rank, session));
    }
    picked.sort_by_key(|(rank, _)| *rank);
    for (_, session) in picked {
        let Ok(props) = session.TryGetMediaPropertiesAsync().ok().and_then(|op| op.get().ok()).ok_or(()) else {
            continue;
        };
        let Ok(thumb) = props.Thumbnail() else { continue };
        let Ok(stream) = thumb.OpenReadAsync().ok().and_then(|op| op.get().ok()).ok_or(()) else {
            continue;
        };
        let Ok(size) = stream.Size() else { continue };
        if size == 0 || size > 12_000_000 {
            continue;
        }
        let Ok(reader) = DataReader::CreateDataReader(&stream) else { continue };
        if reader.LoadAsync(size as u32).ok().and_then(|op| op.get().ok()).is_none() {
            continue;
        }
        let mut buf = vec![0u8; size as usize];
        if reader.ReadBytes(&mut buf).is_err() {
            continue;
        }
        if crate::util::mime_of(&buf) == "image/jpeg" && !buf.starts_with(&[0xff, 0xd8]) {

            continue;
        }
        return Some(buf);
    }
    None
}
