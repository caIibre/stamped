use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use serde_json::Value;
use sha2::{Digest, Sha256};

use super::model::Lyrics;
use super::parse;

const UA: &str = "Stamped/2.2 (https://discord.gg/dyhF7492h2)";
/// Hard limit for one lookup.
const TOTAL_MS: u64 = 4500;
/// Once a line-timed result is in, wait only this long for a word-timed one.
const GRACE_AFTER_LINE_MS: u64 = 1100;

fn client() -> reqwest::blocking::Client {
    reqwest::blocking::Client::builder()
        .user_agent(UA)
        .timeout(Duration::from_millis(4200))
        .connect_timeout(Duration::from_millis(1800))
        .build()
        .unwrap_or_else(|_| reqwest::blocking::Client::new())
}

enum Answer {
    Found(Value),
    /// The server answered and the song is not there.
    Missing,
    /// Timeout, connection error or bad payload.
    Failed,
}

fn get_json(client: &reqwest::blocking::Client, url: &str, query: &[(&str, String)]) -> Answer {
    match client.get(url).query(query).send() {
        Ok(resp) => {
            let status = resp.status();
            if status.is_success() {
                match resp.json::<Value>() {
                    Ok(v) => Answer::Found(v),
                    Err(_) => Answer::Failed,
                }
            } else if status.is_client_error() {
                Answer::Missing
            } else {
                Answer::Failed
            }
        }
        Err(_) => Answer::Failed,
    }
}

struct Outcome {
    lyrics: Option<Lyrics>,
    answered: bool,
}

impl Outcome {
    fn from_answer(a: Answer, parse: impl FnOnce(&Value) -> Option<Lyrics>) -> Outcome {
        match a {
            Answer::Found(v) => Outcome { lyrics: parse(&v).filter(|l| !l.is_empty()), answered: true },
            Answer::Missing => Outcome { lyrics: None, answered: true },
            Answer::Failed => Outcome { lyrics: None, answered: false },
        }
    }
}

fn lyricsplus(c: &reqwest::blocking::Client, title: &str, artist: &str, album: &str, secs: u64) -> Outcome {
    let mut q: Vec<(&str, String)> = vec![("title", title.into())];
    if !artist.is_empty() {
        q.push(("artist", artist.into()));
    }
    if !album.is_empty() {
        q.push(("album", album.into()));
    }
    if secs > 0 {
        q.push(("duration", secs.to_string()));
    }
    Outcome::from_answer(get_json(c, "https://lyricsplus.binimum.org/v2/lyrics/get", &q), parse::parse_lyricsplus)
}

fn liriqo(c: &reqwest::blocking::Client, title: &str, artist: &str, secs: u64) -> Outcome {
    let mut q: Vec<(&str, String)> = vec![("title", title.into())];
    if !artist.is_empty() {
        q.push(("artist", artist.into()));
    }
    if secs > 0 {
        q.push(("duration", secs.to_string()));
    }
    Outcome::from_answer(get_json(c, "https://api.liriqo-alfarrizi.my.id/v1/lyrics", &q), parse::parse_liriqo)
}

fn lrclib(c: &reqwest::blocking::Client, title: &str, artist: &str, album: &str, secs: u64) -> Outcome {
    let mut q: Vec<(&str, String)> = vec![("track_name", title.into())];
    if !artist.is_empty() {
        q.push(("artist_name", artist.into()));
    }
    if !album.is_empty() {
        q.push(("album_name", album.into()));
    }
    if secs > 0 {
        q.push(("duration", secs.to_string()));
    }
    Outcome::from_answer(get_json(c, "https://lrclib.net/api/get", &q), |v| {
        let synced = v.get("syncedLyrics").and_then(|x| x.as_str())?;
        parse::parse_lrc(synced)
    })
}

fn artist_matches(want: &str, got: &str) -> bool {
    let want = want.to_lowercase();
    let got = got.to_lowercase();
    let first = |s: &str| s.split([',', '&', '/', ';']).next().unwrap_or("").trim().to_string();
    let w = first(&want);
    let g = first(&got);
    !w.is_empty() && !g.is_empty() && (g.contains(&w) || w.contains(&g))
}

fn pick_search(v: &Value, title: &str, artist: &str, secs: u64) -> Option<Lyrics> {
    let arr = v.as_array()?;
    let tl = title.trim().to_lowercase();
    let mut best: Option<(i64, Lyrics)> = None;
    for item in arr {
        let Some(synced) = item.get("syncedLyrics").and_then(|x| x.as_str()) else { continue };
        if synced.trim().is_empty() {
            continue;
        }
        let Some(l) = parse::parse_lrc(synced).filter(|l| !l.is_empty()) else { continue };
        let dur = item.get("duration").and_then(|x| x.as_u64()).unwrap_or(0);
        let t = item.get("trackName").and_then(|x| x.as_str()).unwrap_or("").to_lowercase();
        let a = item.get("artistName").and_then(|x| x.as_str()).unwrap_or("");
        let mut score: i64 = 0;
        if secs > 0 && dur > 0 {
            let diff = (dur as i64 - secs as i64).abs();
            score -= diff * 6;
            if diff > 15 {
                score -= 10_000;
            }
        }
        if t == tl {
            score += 180;
        } else if t.contains(&tl) || tl.contains(&t) {
            score += 100;
        }
        if !artist.is_empty() {
            if artist_matches(artist, a) {
                score += 140;
            } else {
                score -= 60;
            }
        }
        score += (l.lines.len() as i64).min(80);
        if best.as_ref().map(|(s, _)| score > *s).unwrap_or(true) {
            best = Some((score, l));
        }
    }
    best.map(|(_, l)| l)
}

fn lrclib_search(c: &reqwest::blocking::Client, title: &str, artist: &str, secs: u64) -> Outcome {
    let mut q: Vec<(&str, String)> = vec![("track_name", title.into())];
    if !artist.is_empty() {
        q.push(("artist_name", artist.into()));
    } else {
        q.push(("q", title.into()));
    }
    Outcome::from_answer(get_json(c, "https://lrclib.net/api/search", &q), |v| pick_search(v, title, artist, secs))
}

fn cache_path(cache_dir: &Path, title: &str, artist: &str, duration_ms: u64) -> PathBuf {
    let key = format!(
        "{}|{}|{}",
        title.trim().to_lowercase(),
        artist.trim().to_lowercase(),
        duration_ms / 1000
    );
    let hash = hex::encode(Sha256::digest(key.as_bytes()));
    cache_dir.join("lyrics").join(format!("{}.json", &hash[..24]))
}

fn better(a: &Lyrics, b: &Lyrics) -> bool {
    match (a.word_synced, b.word_synced) {
        (true, false) => true,
        (false, true) => false,
        _ => a.lines.len() > b.lines.len(),
    }
}

struct Job {
    lyrics: Option<Lyrics>,
    answered: bool,
}

/// Looks up lyrics for a track. Returns the best available timing: word sync
/// first, then line sync. All providers run at once; the first word-timed
/// answer wins, and a line-timed answer is returned soon after it arrives.
/// Successful results and confirmed misses are cached on disk.
pub fn fetch(
    cache_dir: &Path,
    title: &str,
    artist: &str,
    album: &str,
    duration_ms: u64,
    force: bool,
) -> Option<Lyrics> {
    let title = title.trim();
    let artist = artist.trim();
    let album = album.trim();
    if title.is_empty() {
        return None;
    }
    let path = cache_path(cache_dir, title, artist, duration_ms);
    if !force {
        if let Ok(text) = std::fs::read_to_string(&path) {
            if let Ok(cached) = serde_json::from_str::<Option<Lyrics>>(&text) {
                return cached.filter(|l| !l.is_empty());
            }
        }
    }

    let c = client();
    let secs = duration_ms / 1000;
    let (tx, rx) = mpsc::channel::<Job>();
    let mut jobs = 0usize;

    macro_rules! spawn_job {
        ($outcome:expr) => {{
            let tx = tx.clone();
            jobs += 1;
            std::thread::spawn(move || {
                let o = $outcome;
                let _ = tx.send(Job { lyrics: o.lyrics, answered: o.answered });
            });
        }};
    }

    {
        let (c, t, a, al) = (c.clone(), title.to_string(), artist.to_string(), album.to_string());
        spawn_job!(lyricsplus(&c, &t, &a, &al, secs));
    }
    {
        let (c, t, a) = (c.clone(), title.to_string(), artist.to_string());
        spawn_job!(liriqo(&c, &t, &a, secs));
    }
    {
        let (c, t, a, al) = (c.clone(), title.to_string(), artist.to_string(), album.to_string());
        spawn_job!(lrclib(&c, &t, &a, &al, secs));
    }
    {
        let (c, t, a) = (c.clone(), title.to_string(), artist.to_string());
        spawn_job!(lrclib_search(&c, &t, &a, secs));
    }
    drop(tx);

    let started = Instant::now();
    let hard_deadline = started + Duration::from_millis(TOTAL_MS);
    let mut best: Option<Lyrics> = None;
    let mut answered_count = 0usize;
    let mut first_line_at: Option<Instant> = None;

    while jobs > 0 {
        let deadline = match first_line_at {
            Some(t) => hard_deadline.min(t + Duration::from_millis(GRACE_AFTER_LINE_MS)),
            None => hard_deadline,
        };
        let now = Instant::now();
        if now >= deadline {
            break;
        }
        let Ok(job) = rx.recv_timeout(deadline - now) else {
            break;
        };
        jobs -= 1;
        if job.answered {
            answered_count += 1;
        }
        if let Some(l) = job.lyrics.filter(|l| !l.is_empty()) {
            if l.word_synced {
                // Nothing beats word timing: stop waiting for slower providers.
                best = Some(l);
                break;
            }
            if first_line_at.is_none() {
                first_line_at = Some(Instant::now());
            }
            if best.as_ref().map(|b| better(&l, b)).unwrap_or(true) {
                best = Some(l);
            }
        }
    }

    // Only remember a miss when the providers actually answered. A full
    // network outage must not turn into a permanent "no lyrics" result.
    let cacheable = best.is_some() || answered_count >= 2;
    if cacheable {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Ok(text) = serde_json::to_string(&best) {
            let _ = std::fs::write(&path, text);
        }
    }
    best
}
