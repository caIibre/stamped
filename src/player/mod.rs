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

    pub lyrics_state: String,
    pub shift_secs: f64,
    pub cover_palette: Option<palette::Palette>,

    pub cursor: Option<CursorPos>,

    pub track_key: String,
}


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


#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Installed {
    pub spotify: bool,
    pub apple: bool,
    pub liner: bool,
}

impl Installed {
    pub fn merge(&mut self, other: &Installed) {
        self.spotify |= other.spotify;
        self.apple |= other.apple;
        self.liner |= other.liner;
    }

    pub fn get(&self, id: &str) -> bool {
        match id {
            "spotify" => self.spotify,
            "apple" => self.apple,
            "liner" => self.liner,
            _ => false,
        }
    }
}

pub fn installed() -> Installed {
    #[cfg(windows)]
    {
        windows::installed()
    }
    #[cfg(target_os = "macos")]
    {
        macos::installed()
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        Installed::default()
    }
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

    pub updated_age_ms: u64,
    pub playing: bool,

    pub art_url: Option<String>,
}

#[derive(Clone, Debug, Default)]
pub struct RawNow {
    pub spotify_open: bool,
    pub apple_open: bool,
    pub liner_open: bool,
    pub active: Option<RawTrack>,
}


enum Resolved {
    Lyrics { key: String, lyrics: Option<Lyrics> },
    Art { key: String, art: Artwork, palette: Option<palette::Palette> },
}

fn poll(provider: &str) -> RawNow {
    #[cfg(windows)]
    {
        windows::poll(provider)
    }
    #[cfg(target_os = "macos")]
    {
        macos::poll(provider)
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = provider;
        RawNow::default()
    }
}


fn app_artwork(track: &RawTrack, cache: &std::path::Path) -> Option<Vec<u8>> {
    #[cfg(windows)]
    {
        let _ = cache;
        windows::fetch_artwork(track)
    }
    #[cfg(target_os = "macos")]
    {
        macos::fetch_artwork(track, cache)
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = (track, cache);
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
    Artwork { key: key.to_string(), mime, data_url, animated, visualiser_url: String::new(), visualiser_mime: String::new(), visualiser_checked: false }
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


#[allow(clippy::too_many_arguments)]
fn meta_signature(
    now: &RawNow,
    key: &str,
    playing: bool,
    lyrics_state: &str,
    shift: f64,
    has_palette: bool,
    lyrics_len: usize,
) -> String {
    format!(
        "{:?}|{}|{}|{}|{}|{}|{}|{}|{}|{}|{}",
        now.active,
        key,
        playing,
        lyrics_state,
        shift,
        has_palette,
        now.spotify_open,
        now.apple_open,
        now.liner_open,
        lyrics_len,
        now.active.is_some()
    )
}

const POLL_MS: u64 = 90;
const TICK_MS: u64 = 100;

const PAUSED_POLL_MS: u64 = 320;
const IDLE_POLL_MS: u64 = 900;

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
    let mut searching = false;
    let mut last_meta = String::new();
    let mut last_tick = Instant::now();
    let mut anchor_pos = 0.0f64;
    let mut anchor_at = Instant::now();
    let mut last_seen = (u64::MAX, u64::MAX);
    let mut last_live: Option<Instant> = None;
    let (tx, rx) = mpsc::channel::<Resolved>();

    loop {
        let force = state.refresh.swap(false, Ordering::SeqCst);
        if force {
            last_key.clear();
        }


        while let Ok(msg) = rx.try_recv() {
            match msg {
                Resolved::Lyrics { key, lyrics: found } => {
                    if key == last_key {
                        lyrics = found;
                        searching = false;
                        last_meta.clear();
                    }
                }
                Resolved::Art { key, art, palette } => {
                    if key == last_key {


                        cover_palette = palette;
                        let _ = app.emit("artwork:changed", &art);
                        if let Ok(mut slot) = state.art.lock() {
                            *slot = Some(art);
                        }
                        last_meta.clear();
                    }
                }
            }
        }

        let provider = state.settings.lock().map(|s| s.provider.clone()).unwrap_or_else(|_| "auto".into());
        let mut now = poll(&provider);
        let drop_paused = match &now.active {
            Some(t) if !t.playing => {
                let polled = track_key(t);
                let grace_done = last_live.map(|x| x.elapsed() >= Duration::from_secs(5)).unwrap_or(true);
                polled != last_key || grace_done
            }
            _ => false,
        };
        if drop_paused {
            now.active = None;
        }
        let key = now.active.as_ref().map(track_key).unwrap_or_default();

        if key != last_key {
            last_key = key.clone();
            // The old cover's palette must never ride along with a new track.
            cover_palette = None;
            lyrics = None;
            searching = now.active.is_some();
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


            let searching_state = compose(&state, &now, &key, anchor_pos as u64, None, None, searching);
            emit_state(&app, &searching_state);
            last_meta.clear();

            if let Some(t) = &now.active {
                spawn_lyrics(tx.clone(), state.cache_dir.clone(), key.clone(), t, force);
                let have_cover = state
                    .art
                    .lock()
                    .map(|g| g.as_ref().map(|a| a.key == key && !a.data_url.is_empty()).unwrap_or(false))
                    .unwrap_or(false);
                if !have_cover {
                    spawn_art(tx.clone(), key.clone(), t.clone(), state.cache_dir.clone());
                }
            }
        }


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

        let lyrics_state = match (&now.active, &lyrics) {
            (None, _) => "idle",
            (Some(_), Some(l)) if l.word_synced => "word",
            (Some(_), Some(_)) => "line",
            (Some(_), None) if searching => "searching",
            (Some(_), None) => "none",
        };
        let shift = state.shift.lock().map(|s| s.secs).unwrap_or(0.0);
        let sig = meta_signature(
            &now,
            &key,
            active && playing,
            lyrics_state,
            if active { shift } else { 0.0 },
            cover_palette.is_some(),
            lyrics.as_ref().map(|l| l.lines.len()).unwrap_or(0),
        );
        if sig != last_meta {
            last_meta = sig;

            let ps = compose(&state, &now, &key, eff_pos, lyrics.clone(), cover_palette.clone(), searching);
            emit_state(&app, &ps);
        } else if let Ok(mut guard) = state.player.lock() {
            guard.position_ms = eff_pos;
            guard.playing = active && playing;
        }


        let live = active && playing;
        if live {
            last_live = Some(Instant::now());
        }
        let idle = !live && last_live.map(|t| t.elapsed() >= Duration::from_secs(5)).unwrap_or(true);
        if idle != state.song_idle.swap(idle, Ordering::SeqCst) {
            crate::wallpaper::sync(&app);
        }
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

    std::thread::spawn(move || {
        let found = providers::fetch(&cache, &title, &artist, &album, dur, force);
        let _ = tx.send(Resolved::Lyrics { key, lyrics: found });
    });
}

fn spawn_art(tx: Sender<Resolved>, key: String, track: RawTrack, cache: std::path::PathBuf) {
    std::thread::spawn(move || {
        // Cover and Canvas lookup run at the same time. The cover lands first
        // (a few hundred ms); the Canvas answer lands as soon as the public
        // index answers, so the clip switches right after the song.
        let (done_tx, done_rx) = mpsc::channel::<(Artwork, Option<palette::Palette>)>();
        let cover_tx = tx.clone();
        let cover_key = key.clone();
        let cover_track = track.clone();
        let cover_cache = cache.clone();
        std::thread::spawn(move || {
            #[cfg(windows)]
            unsafe {
                use ::windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
                let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            }
            // The cover is always the real static album art.
            let cover_bytes = app_artwork(&cover_track, &cover_cache).or_else(|| canvas::cover(&cover_track));
            let (base, pal) = match cover_bytes {
                Some(bytes) => {
                    let pal = palette::from_image(&bytes);
                    (make_art(&cover_key, bytes), pal)
                }
                None => (Artwork { key: cover_key.clone(), ..Default::default() }, None),
            };
            // Send the cover first so it shows at once.
            let _ = cover_tx.send(Resolved::Art { key: cover_key, art: base.clone(), palette: pal.clone() });
            let _ = done_tx.send((base, pal));
        });

        // Only the clip URL is resolved here; the window streams the video
        // straight from the CDN so its first frames show while it downloads.
        let clip = canvas::resolve(&track);

        let (mut art, pal) = done_rx
            .recv()
            .unwrap_or_else(|_| (Artwork { key: key.clone(), ..Default::default() }, None));
        // Then the visualiser clip (Spotify Canvas), kept separate from the cover.
        // The wallpaper and window draw it as the blurred backdrop only. This
        // second event always fires (with or without a clip) so the client can
        // drop the previous track's clip straight away.
        art.visualiser_checked = true;
        if let Some(url) = clip {
            art.visualiser_mime = "video/mp4".to_string();
            art.visualiser_url = url;
        }
        let _ = tx.send(Resolved::Art { key, art, palette: pal });
    });
}
