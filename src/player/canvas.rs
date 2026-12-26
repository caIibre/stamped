//! Spotify Canvas lookup: resolves the playing Spotify track to its looping
//! Canvas video and returns the MP4 bytes. Everything is best-effort; the
//! caller keeps the regular cover art when nothing is found.

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

use super::RawTrack;

const SEARCH_HASH: &str = "12d940b3f7381506a82ff5382eb59b0ed65118656e6bcdfbe4cebc528f75d29d";
const APP_VERSION: &str = "1.2.96.390.gd46a85db";
const WEB_CLIENT_ID: &str = "d8a5ed958d274c2e8ee717e6a4b0971d";
const TOTP_SECRET: &str = ",7/*F(\"rLJ2oxaKL^f+E1xvP@N";
const TOTP_VERSION: u32 = 61;
const UA: &str = "Mozilla/5.0 (X11; Linux x86_64; rv:153.0) Gecko/20100101 Firefox/153.0";

fn client() -> Option<&'static reqwest::blocking::Client> {
    static CLIENT: OnceLock<Option<reqwest::blocking::Client>> = OnceLock::new();
    CLIENT
        .get_or_init(|| {
            reqwest::blocking::Client::builder()
                .timeout(Duration::from_secs(9))
                .connect_timeout(Duration::from_secs(5))
                .user_agent(UA)
                .build()
                .ok()
        })
        .as_ref()
}

// ── SHA-1 + HMAC-SHA1 (small, dependency-free; used only for the TOTP) ─────

fn sha1(data: &[u8]) -> [u8; 20] {
    let mut h: [u32; 5] = [0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0];
    let mut msg = data.to_vec();
    let bits = (data.len() as u64).wrapping_mul(8);
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bits.to_be_bytes());
    for chunk in msg.chunks(64) {
        let mut w = [0u32; 80];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([chunk[i * 4], chunk[i * 4 + 1], chunk[i * 4 + 2], chunk[i * 4 + 3]]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let (mut a, mut b, mut c, mut d, mut e) = (h[0], h[1], h[2], h[3], h[4]);
        for (i, &wi) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A827999u32),
                20..=39 => (b ^ c ^ d, 0x6ED9EBA1),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1BBCDC),
                _ => (b ^ c ^ d, 0xCA62C1D6),
            };
            let temp = a.rotate_left(5).wrapping_add(f).wrapping_add(e).wrapping_add(k).wrapping_add(wi);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
    }
    let mut out = [0u8; 20];
    for (i, word) in h.iter().enumerate() {
        out[i * 4..i * 4 + 4].copy_from_slice(&word.to_be_bytes());
    }
    out
}

fn hmac_sha1(key: &[u8], data: &[u8]) -> [u8; 20] {
    let mut k = [0u8; 64];
    if key.len() > 64 {
        k[..20].copy_from_slice(&sha1(key));
    } else {
        k[..key.len()].copy_from_slice(key);
    }
    let mut inner = Vec::with_capacity(64 + data.len());
    let mut outer = Vec::with_capacity(64 + 20);
    for &b in &k {
        inner.push(b ^ 0x36);
        outer.push(b ^ 0x5c);
    }
    inner.extend_from_slice(data);
    let inner_hash = sha1(&inner);
    outer.extend_from_slice(&inner_hash);
    sha1(&outer)
}

fn totp_code(epoch_secs: u64) -> String {
    // The web player derives its key by XORing each secret character, writing
    // the decimal code points back as ASCII, then base32 round-tripping it.
    // The base32 encode/decode is the identity, so the key is those digits.
    let key: Vec<u8> = TOTP_SECRET
        .chars()
        .enumerate()
        .map(|(i, ch)| (ch as u32) ^ ((i as u32 % 33) + 9))
        .map(|n| n.to_string())
        .collect::<String>()
        .into_bytes();
    let counter = epoch_secs / 30;
    let mut msg = [0u8; 8];
    msg.copy_from_slice(&counter.to_be_bytes());
    let digest = hmac_sha1(&key, &msg);
    let offset = (digest[19] & 0x0f) as usize;
    let binary = (((digest[offset] & 0x7f) as u32) << 24)
        | ((digest[offset + 1] as u32) << 16)
        | ((digest[offset + 2] as u32) << 8)
        | digest[offset + 3] as u32;
    format!("{:06}", binary % 1_000_000)
}

// ── Spotify anonymous web-player session ───────────────────────────────────

struct Session {
    access_token: String,
    client_token: String,
    device_id: String,
    expires_at: Instant,
}

fn device_id() -> String {
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let a = (nanos & 0xffff_ffff) as u32;
    let b = (nanos >> 32) as u32;
    let c = std::process::id();
    format!("{:08x}-{:04x}-4{:03x}-8{:03x}-{:08x}{:04x}", a, (b >> 16) as u16, b & 0xfff, (a >> 12) & 0xfff, c, (b & 0xffff) as u16)
}

fn fetch_session() -> Option<Session> {
    let c = client()?;
    let now_secs = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs();
    let code = totp_code(now_secs);
    let token_url = format!(
        "https://open.spotify.com/api/token?reason=init&productType=web-player&totp={code}&totpServer={code}&totpVer={TOTP_VERSION}"
    );
    let token_res = c
        .get(&token_url)
        .header("Accept", "*/*")
        .header("Referer", "https://open.spotify.com/")
        .send()
        .ok()?;
    if !token_res.status().is_success() {
        return None;
    }
    let token_json: Value = token_res.json().ok()?;
    let access_token = token_json.get("accessToken")?.as_str()?.to_string();
    let expires_ms = token_json.get("accessTokenExpirationTimestampMs").and_then(|v| v.as_u64()).unwrap_or(now_secs * 1000 + 3_000_000);
    let ttl_ms = expires_ms.saturating_sub(now_secs * 1000).clamp(60_000, 3_600_000);

    let dev = device_id();
    let payload = json!({
        "client_data": {
            "client_version": APP_VERSION,
            "client_id": WEB_CLIENT_ID,
            "js_sdk_data": {
                "device_brand": "unknown",
                "device_model": "unknown",
                "os": "android",
                "os_version": "unknown",
                "device_id": dev,
                "device_type": "computer"
            }
        }
    });
    let client_res = c
        .post("https://clienttoken.spotify.com/v1/clienttoken")
        .header("Accept", "application/json")
        .header("Origin", "https://open.spotify.com")
        .header("Referer", "https://open.spotify.com/")
        .json(&payload)
        .send()
        .ok()?;
    if !client_res.status().is_success() {
        return None;
    }
    let client_json: Value = client_res.json().ok()?;
    let client_token = client_json.pointer("/granted_token/token")?.as_str()?.to_string();
    Some(Session { access_token, client_token, device_id: dev, expires_at: Instant::now() + Duration::from_millis(ttl_ms) })
}

fn session() -> Option<Session> {
    static SESSION: OnceLock<Mutex<Option<Session>>> = OnceLock::new();
    let lock = SESSION.get_or_init(|| Mutex::new(None));
    let mut guard = lock.lock().ok()?;
    if let Some(s) = guard.as_ref() {
        if Instant::now() + Duration::from_secs(45) < s.expires_at {
            return Some(Session {
                access_token: s.access_token.clone(),
                client_token: s.client_token.clone(),
                device_id: s.device_id.clone(),
                expires_at: s.expires_at,
            });
        }
    }
    let fresh = fetch_session()?;
    *guard = Some(fresh);
    guard.as_ref().map(|s| Session {
        access_token: s.access_token.clone(),
        client_token: s.client_token.clone(),
        device_id: s.device_id.clone(),
        expires_at: s.expires_at,
    })
}

fn words(value: &str) -> Vec<String> {
    let lower = value.to_lowercase();
    let cleaned: String = lower
        .chars()
        .map(|ch| if ch.is_alphanumeric() { ch } else { ' ' })
        .collect();
    cleaned
        .split_whitespace()
        .filter(|w| !matches!(*w, "feat" | "ft" | "featuring" | "official" | "video" | "audio"))
        .map(|w| w.to_string())
        .collect()
}

fn overlap(a: &str, b: &str) -> f32 {
    let wa = words(a);
    let wb = words(b);
    if wa.is_empty() || wb.is_empty() {
        return 0.0;
    }
    let common = wa.iter().filter(|w| wb.contains(w)).count();
    common as f32 / wa.len().max(wb.len()) as f32
}

/// One search hit: Spotify track id plus the album cover URL from the same
/// public web-player response (the place Spotify itself loads covers from).
struct Hit {
    id: String,
    cover: Option<String>,
}

fn search_tracks(title: &str, artist: &str) -> Vec<Hit> {
    let Some(s) = session() else { return Vec::new() };
    let Some(c) = client() else { return Vec::new() };
    let variables = json!({
        "query": format!("{title} {artist}"),
        "limit": 10,
        "offset": 0,
        "numberOfTopResults": 10,
        "includeArtistHasConcertsField": false,
        "includeAudiobooks": true,
        "includeAuthors": false,
        "includePreReleases": true,
        "includeAlbumPreReleases": false,
        "includeEpisodeContentRatingsV2": true,
        "sectionFilters": ["GENERIC", "VIDEO_CONTENT"]
    });
    let body = json!({
        "variables": variables,
        "operationName": "searchTopResultsList",
        "extensions": { "persistedQuery": { "version": 1, "sha256Hash": SEARCH_HASH } }
    });
    let Ok(res) = c
        .post("https://api-partner.spotify.com/pathfinder/v2/query")
        .header("Accept", "application/json")
        .header("Content-Type", "application/json;charset=UTF-8")
        .header("Origin", "https://open.spotify.com")
        .header("Referer", "https://open.spotify.com/")
        .header("app-platform", "WebPlayer")
        .header("spotify-app-version", APP_VERSION)
        .header("Authorization", format!("Bearer {}", s.access_token))
        .header("client-token", &s.client_token)
        .json(&body)
        .send()
    else {
        return Vec::new();
    };
    if !res.status().is_success() {
        return Vec::new();
    }
    let Ok(data) = res.json::<Value>() else {
        return Vec::new();
    };
    let items = data
        .pointer("/data/searchV2/topResultsV2/itemsV2")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let mut out: Vec<(f32, Hit)> = Vec::new();
    for item in items {
        let Some(track) = item.pointer("/item/data") else { continue };
        if track.get("__typename").and_then(|v| v.as_str()) != Some("Track") {
            continue;
        }
        let Some(id) = track.get("id").and_then(|v| v.as_str()) else { continue };
        if id.len() != 22 {
            continue;
        }
        let name = track.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let artists: Vec<String> = track
            .pointer("/artists/items")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|a| a.pointer("/profile/name").and_then(|v| v.as_str()).map(|s| s.to_string()))
                    .collect()
            })
            .unwrap_or_default();
        let joined = artists.join(", ");
        let artist_score = overlap(artist, &joined).max(overlap(artist, artists.first().map(|s| s.as_str()).unwrap_or("")));
        let title_score = overlap(title, name);
        let mut cover: Option<(u64, String)> = None;
        if let Some(sources) = track.pointer("/albumOfTrack/coverArt/sources").and_then(|v| v.as_array()) {
            for src in sources {
                let Some(url) = src.get("url").and_then(|v| v.as_str()) else { continue };
                if !url.starts_with("https://i.scdn.co/image/") {
                    continue;
                }
                let width = src.get("width").and_then(|v| v.as_u64()).unwrap_or(0);
                if width >= 300 && cover.as_ref().map(|(w, _)| width > *w).unwrap_or(true) {
                    cover = Some((width, url.to_string()));
                }
            }
        }
        if artist_score >= 0.6 && title_score >= 0.6 {
            out.push((title_score + artist_score, Hit { id: id.to_string(), cover: cover.map(|(_, u)| u) }));
        }
    }
    out.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    out.into_iter().map(|(_, hit)| hit).collect()
}

fn valid_clip_url(url: &str) -> bool {
    url.starts_with("https://") && url.contains("scdn.co")
}

fn canvas_url_for(track_id: &str) -> Option<String> {
    // Ask the three public Canvas indexes at the same time and take the first
    // answer that points at an scdn.co clip. Sequential probes cost up to 2.5s
    // on a miss; in parallel the answer lands in one round trip.
    let id = track_id.to_string();
    let (tx, rx) = std::sync::mpsc::channel::<Option<String>>();
    let probes: [fn(String) -> Option<String>; 3] = [probe_spicy, probe_aura, probe_vercel];
    for probe in probes {
        let tx = tx.clone();
        let id = id.clone();
        std::thread::spawn(move || {
            let _ = tx.send(probe(id));
        });
    }
    let mut left = 3;
    while left > 0 {
        match rx.recv() {
            Ok(Some(url)) => return Some(url),
            Ok(None) => left -= 1,
            Err(_) => break,
        }
    }
    None
}

fn probe_spicy(id: String) -> Option<String> {
    let c = client()?;
    let res = c
        .get(format!("https://regional.canvasstore.slnode.spicylyrics.org/provider/canvaslist/{id}"))
        .send()
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    let v: Value = res.json().ok()?;
    let url = v.pointer(&format!("/data/{id}/url"))?.as_str()?;
    valid_clip_url(url).then(|| url.to_string())
}

fn probe_aura(id: String) -> Option<String> {
    let c = client()?;
    let res = c
        .get(format!("https://canvas.auramusic.site/api/canvas?trackId={id}"))
        .send()
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    let v: Value = res.json().ok()?;
    let url = v.get("canvasUrl")?.as_str()?;
    valid_clip_url(url).then(|| url.to_string())
}

fn probe_vercel(id: String) -> Option<String> {
    let c = client()?;
    let res = c
        .get(format!("https://spotify-canva.vercel.app/api/canvas?trackId={id}"))
        .send()
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    let v: Value = res.json().ok()?;
    let url = v
        .pointer("/data/canvasesList/0/canvasUrl")
        .or_else(|| v.pointer("/canvasesList/0/canvasUrl"))
        .and_then(|u| u.as_str())?;
    valid_clip_url(url).then(|| url.to_string())
}

fn lookup_url(track: &RawTrack) -> Option<String> {
    let hits = search_tracks(&track.title, &track.artist);
    // Check the best few matches at the same time; any match with the right
    // Canvas is good enough.
    let (tx, rx) = std::sync::mpsc::channel::<Option<String>>();
    let mut count = 0usize;
    for hit in hits.into_iter().take(3) {
        let tx = tx.clone();
        count += 1;
        std::thread::spawn(move || {
            let _ = tx.send(canvas_url_for(&hit.id));
        });
    }
    let mut left = count;
    while left > 0 {
        match rx.recv() {
            Ok(Some(url)) => return Some(url),
            Ok(None) => left -= 1,
            Err(_) => break,
        }
    }
    None
}

fn download_image(url: &str) -> Option<Vec<u8>> {
    let res = client()?.get(url).send().ok()?;
    if !res.status().is_success() {
        return None;
    }
    let bytes = res.bytes().ok()?.to_vec();
    if bytes.len() < 512 {
        return None;
    }
    let head = &bytes[..bytes.len().min(16)];
    let image = head.starts_with(&[0xFF, 0xD8])
        || head.starts_with(b"\x89PNG")
        || head.starts_with(b"RIFF")
        || head.starts_with(b"GIF8");
    if image {
        Some(bytes)
    } else {
        None
    }
}

/// Album cover for a track, pulled from Spotify's public web catalogue without
/// the Spotify app being open. Cached per track signature.
pub fn cover(track: &RawTrack) -> Option<Vec<u8>> {
    if track.title.trim().is_empty() || track.artist.trim().is_empty() {
        return None;
    }
    type Cache = HashMap<String, (Instant, Option<Vec<u8>>)>;
    static CACHE: OnceLock<Mutex<Cache>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    let key = format!("{}|{}", track.title.trim().to_lowercase(), track.artist.trim().to_lowercase());
    if let Ok(mut guard) = cache.lock() {
        if let Some((at, value)) = guard.get(&key) {
            if at.elapsed() < Duration::from_secs(1800) {
                return value.clone();
            }
        }
        if guard.len() > 32 {
            guard.clear();
        }
    }
    let mut found = None;
    for hit in search_tracks(&track.title, &track.artist).into_iter().take(3) {
        if let Some(url) = hit.cover {
            if let Some(bytes) = download_image(&url) {
                found = Some(bytes);
                break;
            }
        }
    }
    if let Ok(mut guard) = cache.lock() {
        guard.insert(key, (Instant::now(), found.clone()));
    }
    found
}

/// Public Canvas clip URL for a playing track, cached per track signature.
/// Only the URL is resolved here: the windows stream the clip straight from
/// the CDN, so the first frames show while the rest is still downloading.
pub fn resolve(track: &RawTrack) -> Option<String> {
    if track.title.trim().is_empty() || track.artist.trim().is_empty() {
        return None;
    }
    type Cache = HashMap<String, (Instant, Option<String>)>;
    static CACHE: OnceLock<Mutex<Cache>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    let key = format!(
        "{}|{}",
        track.title.trim().to_lowercase(),
        track.artist.trim().to_lowercase()
    );
    if let Ok(mut guard) = cache.lock() {
        if let Some((at, value)) = guard.get(&key) {
            if at.elapsed() < Duration::from_secs(1800) {
                return value.clone();
            }
        }
        if guard.len() > 32 {
            guard.clear();
        }
    }
    let found = lookup_url(track);
    if let Ok(mut guard) = cache.lock() {
        guard.insert(key, (Instant::now(), found.clone()));
    }
    found
}
