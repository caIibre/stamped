#[cfg(target_os = "macos")]
pub mod macos;
mod canvas;
#[cfg(windows)]
pub mod windows;

use serde::{Deserialize, Serialize};
use std::sync::atomic::Ordering;
use std::sync::mpsc::{self, Sender};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

use crate::lyrics::{palette, providers, Lyrics};
use crate::state::{AppState, Artwork};

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TrackInfo {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PlayerState {
    pub spotify_open: bool,
    pub apple_open: bool,
    pub liner_open: bool,
    pub source: Option<String>,
    pub playing: bool,
    pub track: Option<TrackInfo>,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub lyrics: Option<Lyrics>,
    /// "idle" | "searching" | "word" | "line" | "none"
    pub lyrics_state: String,
    pub shift_secs: f64,
    pub cover_palette: Option<palette::Palette>,
    /// Global pointer position in physical screen pixels, for the magnetic styles.
    pub cursor: Option<CursorPos>,
    /// Changes with every new song; the UI fetches artwork for this key.
    pub track_key: String,
}

/// Small, frequent position update so lyrics stay tight without resending the whole state.
#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PlayerTick {
    pub position_ms: u64,
    pub playing: bool,
    pub duration_ms: u64,
    pub track_key: String,
    pub cursor: Option<CursorPos>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct CursorPos {
    pub x: f64,
    pub y: f64,
}

fn cursor_pos() -> Option<CursorPos> {
    #[cfg(windows)]
    {
        use ::windows::Win32::Foundation::POINT;
        use ::windows::Win32::UI::WindowsAndMessaging::GetCursorPos;
        let mut pt = POINT::default();
        if unsafe { GetCursorPos(&mut pt) }.is_ok() {
            return Some(CursorPos { x: pt.x as f64, y: pt.y as f64 });
        }
    }
    None
}

#[derive(Clone, Debug)]
pub struct RawTrack {
    pub source: &'static str,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: u64,
    pub position_ms: u64,
    /// How long ago the player took its timeline snapshot (ms). 0 when paused.
    pub updated_age_ms: u64,
    pub playing: bool,
}

#[derive(Clone, Debug, Default)]
pub struct RawNow {
    pub spotify_open: bool,
    pub apple_open: bool,
    pub liner_open: bool,
    pub active: Option<RawTrack>,
}

/// Work that runs off the player thread so polling never waits on the network.
enum Resolved {
    Lyrics { key: String, lyrics: Option<Lyrics> },
    Art { key: String, art: Artwork, palette: Option<palette::Palette> },
}

fn poll(app: &AppHandle) -> RawNow {
    #[cfg(windows)]
    {
        let _ = app;
        windows::poll()
    }
    #[cfg(target_os = "macos")]
    {
        let _ = app;
        macos::poll()
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = app;
        RawNow::default()
    }
}

fn artwork() -> Option<Vec<u8>> {
    #[cfg(windows)]
    {
        windows::fetch_artwork()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

fn track_key(t: &RawTrack) -> String {
    format!("{}|{}|{}|{}", t.source, t.title.to_lowercase(), t.artist.to_lowercase(), t.duration_ms / 1000)
}

fn make_art(key: &str, bytes: Vec<u8>) -> Artwork {
    let mime = crate::util::mime_of(&bytes).to_string();
    let animated = crate::util::is_animated(&bytes);
    let data_url = format!("data:{};base64,{}", mime, crate::util::b64_encode(&bytes));
    Artwork { key: key.to_string(), mime, data_url, animated }
}

#[allow(clippy::too_many_arguments)]
fn compose(
    state: &AppState,
    now: &RawNow,
    key: &str,
    eff_pos: u64,
    lyrics: Option<Lyrics>,
    cover_palette: Option<palette::Palette>,
    searching: bool,
) -> PlayerState {
    let shift = state.shift.lock().map(|s| s.secs).unwrap_or(0.0);
    let (track, playing, source, position_ms, duration_ms) = match &now.active {
        Some(t) => (
            Some(TrackInfo { title: t.title.clone(), artist: t.artist.clone(), album: t.album.clone(), duration_ms: t.duration_ms }),
            t.playing,
            Some(t.source.to_string()),
            eff_pos,
            t.duration_ms,
        ),
        None => (None, false, None, 0, 0),
    };
    let lyrics_state = match (&track, &lyrics) {
        (None, _) => "idle",
        (Some(_), Some(l)) if l.word_synced => "word",
        (Some(_), Some(_)) => "line",
        (Some(_), None) if searching => "searching",
        (Some(_), None) => "none",
    };
    PlayerState {
        spotify_open: now.spotify_open,
        apple_open: now.apple_open,
        liner_open: now.liner_open,
        source,
        playing,
        track,
        position_ms,
        duration_ms,
        lyrics: if searching { None } else { lyrics },
        lyrics_state: lyrics_state.to_string(),
        shift_secs: if now.active.is_some() { shift } else { 0.0 },
        cover_palette,
        cursor: None,
        track_key: key.to_string(),
    }
}

pub fn emit_state(app: &AppHandle, ps: &PlayerState) {
    let state = app.state::<AppState>();
    if let Ok(mut guard) = state.player.lock() {
        *guard = ps.clone();
    }
    let _ = app.emit("player:state", ps);
}

fn meta_signature(ps: &PlayerState) -> String {
    format!(
        "{:?}|{:?}|{}|{}|{}|{}|{}|{}|{}|{:?}|{}",
        ps.track_key,
        ps.track,
        ps.playing,
        ps.lyrics_state,
        ps.shift_secs,
        ps.cover_palette.is_some(),
        ps.spotify_open,
        ps.apple_open,
        ps.liner_open,
        ps.source,
        ps.lyrics.as_ref().map(|l| l.lines.len()).unwrap_or(0)
    )
}

const POLL_MS: u64 = 50;
const TICK_MS: u64 = 90;
/// Slower wake-ups when paused or fully idle keep the app near zero CPU.
const PAUSED_POLL_MS: u64 = 160;
const IDLE_POLL_MS: u64 = 400;

pub fn run_loop(app: AppHandle) {
    #[cfg(windows)]
    unsafe {
        use ::windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let state = app.state::<AppState>();
    let mut last_key = String::new();
    let mut lyrics: Option<Lyrics> = None;
    let mut cover_palette: Option<palette::Palette> = None;
    let mut last_meta = String::new();
    let mut last_tick = Instant::now();
    let mut anchor_pos = 0.0f64;
    let mut anchor_at = Instant::now();
    let mut last_seen = (u64::MAX, u64::MAX);
    let (tx, rx) = mpsc::channel::<Resolved>();

    loop {
        let force = state.refresh.swap(false, Ordering::SeqCst);
        if force {
            last_key.clear();
        }

        // Pick up finished lyrics and artwork from the background threads.
        while let Ok(msg) = rx.try_recv() {
            match msg {
                Resolved::Lyrics { key, lyrics: found } => {
                    if key == last_key {
                        lyrics = found;
                        last_meta.clear();
                    }
                }
                Resolved::Art { key, art, palette } => {
                    if key == last_key {
                        if palette.is_some() {
                            cover_palette = palette;
                        }
                        let _ = app.emit("artwork:changed", &art);
                        if let Ok(mut slot) = state.art.lock() {
                            *slot = Some(art);
                        }
                        last_meta.clear();
                    }
                }
            }
        }

        let now = poll(&app);
        let key = now.active.as_ref().map(track_key).unwrap_or_default();

        if key != last_key {
            last_key = key.clone();
            lyrics = None;
            cover_palette = None;
            last_seen = (u64::MAX, u64::MAX);
            anchor_at = Instant::now();
            anchor_pos = match &now.active {
                Some(t) => (t.position_ms + t.updated_age_ms) as f64,
                None => 0.0,
            };
            {
                let mut shift = state.shift.lock().unwrap();
                shift.track_key = key.clone();
                let keep = state.settings.lock().map(|s| s.custom_sync_enabled).unwrap_or(false);
                if !keep {
                    shift.secs = 0.0;
                }
            }
            if let Ok(mut art) = state.art.lock() {
                *art = None;
            }
            let searching_state = compose(&state, &now, &key, anchor_pos as u64, None, None, now.active.is_some());
            emit_state(&app, &searching_state);
            last_meta.clear();

            if let Some(t) = &now.active {
                spawn_lyrics(tx.clone(), state.cache_dir.clone(), key.clone(), t, force);
                if !force {
                    spawn_art(tx.clone(), key.clone(), t.clone());
                }
            }
        }

        // Clock: the player reports a position taken at LastUpdatedTime. Adding
        // the age gives the position right now; we anchor to it and carry the
        // time forward ourselves until the next report. Any real jump (seek,
        // pause, drift over 90 ms) re-anchors, so the lyrics never trail.
        let wall = Instant::now();
        let (raw_pos, raw_age, playing, dur, active) = match &now.active {
            Some(t) => (t.position_ms, t.updated_age_ms, t.playing, t.duration_ms, true),
            None => (0, 0, false, 0, false),
        };
        let eff_pos: u64;
        if !active {
            eff_pos = 0;
            last_seen = (u64::MAX, u64::MAX);
            anchor_pos = 0.0;
            anchor_at = wall;
        } else if !playing {
            eff_pos = raw_pos;
            anchor_pos = raw_pos as f64;
            anchor_at = wall;
            last_seen = (raw_pos, raw_age);
        } else {
            let predicted = anchor_pos + wall.saturating_duration_since(anchor_at).as_secs_f64() * 1000.0;
            if last_seen != (raw_pos, raw_age) {
                let cand = (raw_pos + raw_age) as f64;
                if (cand - predicted).abs() > 90.0 {
                    anchor_pos = cand;
                    anchor_at = wall;
                }
                last_seen = (raw_pos, raw_age);
            }
            let mut v = anchor_pos + wall.saturating_duration_since(anchor_at).as_secs_f64() * 1000.0;
            if dur > 0 {
                v = v.min(dur as f64);
            }
            eff_pos = v.max(0.0) as u64;
        }

        let ps = compose(&state, &now, &key, eff_pos, lyrics.clone(), cover_palette.clone(), false);
        let sig = meta_signature(&ps);
        if sig != last_meta {
            last_meta = sig;
            emit_state(&app, &ps);
        } else if let Ok(mut guard) = state.player.lock() {
            guard.position_ms = ps.position_ms;
            guard.playing = ps.playing;
        }

        // Position ticks matter only while something actually plays.
        let live = active && playing;
        if live && last_tick.elapsed() >= Duration::from_millis(TICK_MS) {
            last_tick = Instant::now();
            let tick = PlayerTick { position_ms: eff_pos, playing, duration_ms: dur, track_key: key.clone(), cursor: cursor_pos() };
            let _ = app.emit("player:tick", &tick);
        }

        let keep_awake = state.settings.lock().map(|s| s.keep_awake).unwrap_or(false);
        crate::power::sync(playing && keep_awake);
        let wait = if live { POLL_MS } else if active { PAUSED_POLL_MS } else { IDLE_POLL_MS };
        std::thread::sleep(Duration::from_millis(wait));
    }
}

fn spawn_lyrics(tx: Sender<Resolved>, cache: std::path::PathBuf, key: String, track: &RawTrack, force: bool) {
    let (title, artist, album, dur) = (track.title.clone(), track.artist.clone(), track.album.clone(), track.duration_ms);
    // A fresh client per lookup would add TLS setup time; share one per worker.
    std::thread::spawn(move || {
        let found = providers::fetch(&cache, &title, &artist, &album, dur, force);
        let _ = tx.send(Resolved::Lyrics { key, lyrics: found });
    });
}

fn spawn_art(tx: Sender<Resolved>, key: String, track: RawTrack) {
    std::thread::spawn(move || {
        // Album art: the playing app's own artwork when it gives one, otherwise
        // the cover pulled from Spotify's public catalogue (no Spotify app needed).
        let cover_bytes = artwork().or_else(|| canvas::cover(&track));
        let mut pal = None;
        if let Some(bytes) = cover_bytes {
            pal = palette::from_image(&bytes);
            let art = make_art(&key, bytes);
            let _ = tx.send(Resolved::Art { key: key.clone(), art, palette: pal.clone() });
        }
        // Visualiser: the animated Canvas clip, fetched separately from the cover
        // and shown as the moving backdrop / animated art (any player).
        if let Some(video) = canvas::fetch(&track) {
            let art = make_art(&key, video);
            let _ = tx.send(Resolved::Art { key, art, palette: pal });
        }
    });
}
