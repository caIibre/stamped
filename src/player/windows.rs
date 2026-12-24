use std::cell::RefCell;
use std::time::{Duration, Instant};

use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession, GlobalSystemMediaTransportControlsSessionManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus,
};
use windows::Storage::Streams::DataReader;

use super::{RawNow, RawTrack};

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

/// Liner (tryliner.tech / tryliner.fun) is an Electron player. It does not
/// call app.setAppUserModelId(), so Electron's default Windows AUMID is
/// `electron.app.Liner` (or `electron.app.Liner Staging`). Older builds and
/// shortcuts can also expose the electron-builder appId (`com.hkamori.liner`)
/// or the executable path (`...\Liner.exe`).
fn is_liner(app_id: &str) -> bool {
    let raw = app_id.trim().trim_matches('"');
    let lower = raw.to_lowercase();
    if lower.is_empty() {
        return false;
    }
    // Never match unrelated apps that happen to contain "liner".
    if lower.contains("spliner")
        || lower.contains("calibre")
        || lower.contains("caliber")
        || lower.contains("koodo")
    {
        return false;
    }

    // Electron's generated AUMID when the app has no explicit AppUserModelID.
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

    // electron-builder appId, staging appId and project identifiers.
    if lower.starts_with("com.hkamori.liner")
        || lower.contains("hkamori.liner")
        || lower.contains("tryliner")
        || lower.contains("@liner/client")
    {
        return true;
    }

    // Executable path / app name used by some Windows versions and shortcuts.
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

/// Current time as a Windows FILETIME (100 ns ticks since 1601).
fn filetime_now() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    const EPOCH_DIFF: i64 = 116_444_736_000_000_000;
    match SystemTime::now().duration_since(UNIX_EPOCH) {
        Ok(d) => EPOCH_DIFF + (d.as_nanos() / 100) as i64,
        Err(_) => EPOCH_DIFF,
    }
}

thread_local! {
    static MANAGER: RefCell<Option<GlobalSystemMediaTransportControlsSessionManager>> = const { RefCell::new(None) };
    static META: RefCell<Vec<(String, Meta, Instant)>> = const { RefCell::new(Vec::new()) };
}

#[derive(Clone, Default)]
struct Meta {
    title: String,
    artist: String,
    album: String,
}

/// One media session manager per thread. Asking Windows for a new one on every
/// poll is slow; the manager itself always lists the current sessions.
fn manager() -> Option<GlobalSystemMediaTransportControlsSessionManager> {
    MANAGER.with(|cell| {
        let mut slot = cell.borrow_mut();
        if let Some(m) = slot.as_ref() {
            return Some(m.clone());
        }
        let m = GlobalSystemMediaTransportControlsSessionManager::RequestAsync().ok()?.get().ok()?;
        *slot = Some(m.clone());
        Some(m)
    })
}

fn status_playing(session: &GlobalSystemMediaTransportControlsSession) -> bool {
    session
        .GetPlaybackInfo()
        .and_then(|info| info.PlaybackStatus())
        .map(|s| s == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
        .unwrap_or(false)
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
    let props = session.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
    let m = Meta {
        title: props.Title().map(|s| s.to_string()).unwrap_or_default(),
        artist: props.Artist().map(|s| s.to_string()).unwrap_or_default(),
        album: props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default(),
    };
    META.with(|cell| {
        let mut list = cell.borrow_mut();
        list.retain(|(id, _, _)| id != app_id);
        list.push((app_id.to_string(), m.clone(), now));
    });
    Some(m)
}

/// Reads what Spotify, Apple Music and Liner are doing through the Windows
/// media session manager. This includes Spotify Connect playback that is
/// running on another device, because the desktop app mirrors it into the
/// media session.
pub fn poll() -> RawNow {
    let mut out = RawNow::default();
    let Some(manager) = manager() else {
        return out;
    };
    let Ok(sessions) = manager.GetSessions() else {
        return out;
    };
    let count = sessions.Size().unwrap_or(0);
    let mut candidates: Vec<(u8, RawTrack)> = Vec::new();

    for i in 0..count {
        let Ok(session) = sessions.GetAt(i) else { continue };
        let Ok(app_id) = session.SourceAppUserModelId() else { continue };
        let app_id = app_id.to_string();
        let Some(source) = source_for(&app_id) else { continue };
        match source {
            "spotify" => out.spotify_open = true,
            "apple" => out.apple_open = true,
            "liner" => out.liner_open = true,
            _ => {}
        }

        let Some(meta) = meta_for(&session, &app_id) else { continue };
        let title = meta.title.trim().to_string();
        let artist = meta.artist.trim().to_string();
        if title.is_empty() {
            continue;
        }
        let playing = status_playing(&session);
        let (position_ms, duration_ms, age_ms) = match session.GetTimelineProperties() {
            Ok(tl) => {
                let pos = tl.Position().map(|t| t.Duration.max(0) as u64 / 10_000).unwrap_or(0);
                let end = tl.EndTime().map(|t| t.Duration.max(0) as u64 / 10_000).unwrap_or(0);
                // The timeline is a snapshot taken at LastUpdatedTime. Without
                // this age the lyrics trail the song by seconds.
                let mut age = 0u64;
                if playing {
                    if let Ok(updated) = tl.LastUpdatedTime() {
                        let delta = filetime_now().saturating_sub(updated.UniversalTime);
                        if delta > 0 {
                            age = (delta as u64 / 10_000).min(8_000);
                        }
                    }
                }
                (pos, end, age)
            }
            Err(_) => (0, 0, 0),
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
            },
        ));
    }

    candidates.sort_by_key(|(rank, _)| *rank);
    out.active = candidates.into_iter().next().map(|(_, t)| t);
    out
}

/// Returns the cover art of the active Spotify, Apple Music or Liner session
/// as bytes. A playing session wins; paused ones are used only when nothing plays.
pub fn fetch_artwork() -> Option<Vec<u8>> {
    let manager = manager()?;
    let sessions = manager.GetSessions().ok()?;
    let count = sessions.Size().ok()?;
    let mut picked: Vec<(u8, GlobalSystemMediaTransportControlsSession)> = Vec::new();
    for i in 0..count {
        let Ok(session) = sessions.GetAt(i) else { continue };
        let Ok(app_id) = session.SourceAppUserModelId() else { continue };
        if source_for(&app_id.to_string()).is_none() {
            continue;
        }
        picked.push((if status_playing(&session) { 0 } else { 1 }, session));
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
        if size == 0 || size > 6_000_000 {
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
        return Some(buf);
    }
    None
}
