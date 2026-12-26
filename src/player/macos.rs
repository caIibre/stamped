use std::cell::Cell;
use std::path::Path;
use std::process::Command;
use std::time::{Duration, Instant};

use super::{Installed, RawNow, RawTrack};

fn osascript(script: &str) -> Option<String> {
    let out = Command::new("osascript").arg("-e").arg(script).output().ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

fn script(app: &str, with_art_url: bool) -> String {
    let art = if with_art_url {
        "\n  set au to \"\"\n  try\n    set au to artwork url of current track\n  end try"
    } else {
        "\n  set au to \"\""
    };
    format!(
        r#"set running to application "{app}" is running
if not running then return "closed"
tell application "{app}"
  set st to (player state as text)
  set t to name of current track
  set ar to artist of current track
  set al to album of current track
  set d to (duration of current track) as text
  set p to ((player position) as text){art}
  return st & "|" & t & "|" & ar & "|" & al & "|" & d & "|" & p & "|" & au
end tell"#
    )
}

fn parse(source: &'static str, raw: &str) -> Option<(bool, Option<RawTrack>)> {
    if raw == "closed" {
        return Some((false, None));
    }
    let parts: Vec<&str> = raw.splitn(7, '|').collect();
    if parts.len() < 6 {
        return Some((true, None));
    }
    let playing = parts[0].contains("playing");
    let position_secs: f64 = parts[5].parse().unwrap_or(0.0);
    let duration_secs: f64 = parts[4].parse().unwrap_or(0.0);
    let art_url = parts
        .get(6)
        .map(|s| s.trim().to_string())
        .filter(|s| s.starts_with("https://") || s.starts_with("http://"));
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
            art_url,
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


pub fn poll(provider: &str) -> RawNow {
    let mut out = RawNow::default();
    let mut tracks: Vec<RawTrack> = Vec::new();
    out.liner_open = liner_running();
    if let Some(raw) = osascript(&script("Spotify", true)) {
        if let Some((open, track)) = parse("spotify", &raw) {
            out.spotify_open = open;
            if let Some(t) = track {
                if provider == "auto" || provider == "spotify" {
                    tracks.push(t);
                }
            }
        }
    }
    if let Some(raw) = osascript(&script("Music", false)) {
        if let Some((open, track)) = parse("apple", &raw) {
            out.apple_open = open;
            if let Some(t) = track {
                if provider == "auto" || provider == "apple" {
                    tracks.push(t);
                }
            }
        }
    }
    tracks.sort_by_key(|t| if t.playing { 0 } else { 1 });
    out.active = tracks.into_iter().next();
    out
}


pub fn installed() -> Installed {
    let has = |paths: &[&str]| paths.iter().any(|p| Path::new(p).exists());
    let spotify = has(&["/Applications/Spotify.app", "/System/Applications/Spotify.app"]);
    let apple = has(&["/System/Applications/Music.app", "/Applications/Music.app"]);
    let liner = has(&["/Applications/Liner.app", "/Applications/Liner Staging.app"]);
    let mut out = Installed { spotify, apple, liner };
    if let Some(raw) = osascript("application \"Spotify\" is running") {
        if raw.contains("true") {
            out.spotify = true;
        }
    }
    if let Some(raw) = osascript("application \"Music\" is running") {
        if raw.contains("true") {
            out.apple = true;
        }
    }
    if liner_running() {
        out.liner = true;
    }
    out
}

fn download(url: &str) -> Option<Vec<u8>> {
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(8))
        .connect_timeout(Duration::from_secs(4))
        .user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15")
        .build()
        .ok()?;
    let res = client.get(url).send().ok()?;
    if !res.status().is_success() {
        return None;
    }
    let bytes = res.bytes().ok()?.to_vec();
    if bytes.len() < 512 || bytes.len() > 12_000_000 {
        return None;
    }
    Some(bytes)
}


pub fn fetch_artwork(track: &RawTrack, cache: &Path) -> Option<Vec<u8>> {
    if let Some(url) = &track.art_url {
        if let Some(bytes) = download(url) {
            return Some(bytes);
        }
    }
    if track.source != "apple" {
        return None;
    }
    let path = cache.join(format!("stamped-art-{}.bin", std::process::id()));
    let _ = std::fs::create_dir_all(cache);
    let posix = path.to_string_lossy().replace('\\', "/");
    let script = format!(
        r#"tell application "Music"
  try
    set d to raw data of artwork 1 of current track
    set f to open for access POSIX file "{posix}" with write permission
    set eof f to 0
    write d to f
    close access f
    return "ok"
  on error
    return "no"
  end try
end tell"#
    );
    let ok = osascript(&script).map(|s| s == "ok").unwrap_or(false);
    if !ok {
        let _ = std::fs::remove_file(&path);
        return None;
    }
    let bytes = std::fs::read(&path).ok();
    let _ = std::fs::remove_file(&path);
    bytes.filter(|b| b.len() > 512)
}
