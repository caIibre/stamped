use std::cell::Cell;
use std::process::Command;
use std::time::{Duration, Instant};

use super::{RawNow, RawTrack};

fn osascript(script: &str) -> Option<String> {
    let out = Command::new("osascript").arg("-e").arg(script).output().ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

fn script(app: &str) -> String {
    format!(
        r#"set running to application "{app}" is running
if not running then return "closed"
tell application "{app}"
  set st to (player state as text)
  set t to name of current track
  set ar to artist of current track
  set al to album of current track
  set d to (duration of current track) as text
  set p to ((player position) as text)
  return st & "|" & t & "|" & ar & "|" & al & "|" & d & "|" & p
end tell"#
    )
}

fn parse(source: &'static str, raw: &str) -> Option<(bool, Option<RawTrack>)> {
    if raw == "closed" {
        return Some((false, None));
    }
    let parts: Vec<&str> = raw.splitn(6, '|').collect();
    if parts.len() < 6 {
        return Some((true, None));
    }
    let playing = parts[0].contains("playing");
    let position_secs: f64 = parts[5].parse().unwrap_or(0.0);
    let duration_secs: f64 = parts[4].parse().unwrap_or(0.0);
    Some((
        true,
        Some(RawTrack {
            source,
            title: parts[1].trim().to_string(),
            artist: parts[2].trim().to_string(),
            album: parts[3].trim().to_string(),
            duration_ms: (duration_secs * 1000.0) as u64,
            position_ms: (position_secs * 1000.0) as u64,
            updated_age_ms: 0,
            playing,
        }),
    ))
}

fn pgrep(args: &[&str]) -> bool {
    Command::new("pgrep")
        .args(args)
        .output()
        .map(|out| out.status.success())
        .unwrap_or(false)
}

/// Liner is an Electron app with no AppleScript API, so macOS can detect that
/// it is running but cannot read its track metadata.
fn liner_running() -> bool {
    thread_local! {
        static CACHE: Cell<Option<(Instant, bool)>> = const { Cell::new(None) };
    }
    CACHE.with(|cache| {
        let now = Instant::now();
        if let Some((at, open)) = cache.get() {
            if now.duration_since(at) < Duration::from_millis(1500) {
                return open;
            }
        }
        let open = pgrep(&["-x", "Liner"])
            || pgrep(&["-x", "Liner Staging"])
            || pgrep(&["-f", "/Liner.app/Contents/MacOS/Liner"])
            || pgrep(&["-f", "/Liner Staging.app/Contents/MacOS/"]);
        cache.set(Some((now, open)));
        open
    })
}

/// Reads Spotify and Apple Music on macOS through AppleScript, and detects
/// whether Liner is running.
pub fn poll() -> RawNow {
    let mut out = RawNow::default();
    let mut tracks: Vec<RawTrack> = Vec::new();
    out.liner_open = liner_running();
    if let Some(raw) = osascript(&script("Spotify")) {
        if let Some((open, track)) = parse("spotify", &raw) {
            out.spotify_open = open;
            if let Some(t) = track {
                tracks.push(t);
            }
        }
    }
    if let Some(raw) = osascript(&script("Music")) {
        if let Some((open, track)) = parse("apple", &raw) {
            out.apple_open = open;
            if let Some(t) = track {
                tracks.push(t);
            }
        }
    }
    tracks.sort_by_key(|t| if t.playing { 0 } else { 1 });
    out.active = tracks.into_iter().next();
    out
}
