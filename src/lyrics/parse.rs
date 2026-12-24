use serde_json::Value;

use super::model::{LyricLine, LyricWord, Lyrics};

/// Fits display words (from `line_text`) onto syllable timings.
///
/// Syllables may split inside a word ("e" + "nough") or carry trailing
/// spaces ("been "). Walking the non-space characters of the syllables
/// against the words gives each display word its own start and end.
pub fn align_words(line_text: &str, syllables: &[(String, u64, u64)], start: u64, end: u64) -> Vec<LyricWord> {
    let words: Vec<&str> = line_text.split_whitespace().collect();
    if words.is_empty() {
        return vec![];
    }
    let end = end.max(start + 1);

    // One (start, end) slot per non-space character in the syllable stream.
    let mut stream: Vec<(u64, u64)> = Vec::new();
    for (text, s, e) in syllables {
        let chars: Vec<char> = text.chars().filter(|c| !c.is_whitespace()).collect();
        let n = chars.len() as u64;
        if n == 0 {
            continue;
        }
        let e = (*e).max(*s + n * 20);
        for j in 0..n {
            let a = s + (e - s) * j / n;
            let b = s + (e - s) * (j + 1) / n;
            stream.push((a, b));
        }
    }

    let total_chars: usize = words.iter().map(|w| w.chars().count()).sum();
    if stream.len() == total_chars {
        let mut out = Vec::with_capacity(words.len());
        let mut cursor = 0usize;
        for w in &words {
            let n = w.chars().count();
            let ws = stream[cursor].0;
            let we = stream[cursor + n - 1].1.max(ws + 60);
            out.push(LyricWord { text: w.to_string(), start_ms: ws, end_ms: we });
            cursor += n;
        }
        return out;
    }

    // Fallback: spread the words by length across the line.
    let weights: Vec<u64> = words.iter().map(|w| w.chars().count() as u64 + 2).collect();
    let total: u64 = weights.iter().sum::<u64>().max(1);
    let mut t = start;
    let mut out = Vec::with_capacity(words.len());
    for (w, weight) in words.iter().zip(weights.iter()) {
        let dur = ((end - start).max(400) * weight / total).max(120);
        let we = (t + dur).min(end.max(t + 120));
        out.push(LyricWord { text: w.to_string(), start_ms: t, end_ms: we });
        t = we;
    }
    out
}

fn value_u64(v: &Value, key: &str) -> Option<u64> {
    v.get(key).and_then(|x| x.as_u64().or_else(|| x.as_f64().map(|f| f.max(0.0) as u64)))
}

fn value_str<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v.get(key).and_then(|x| x.as_str())
}

fn is_background(v: &Value) -> bool {
    v.get("isBackground").and_then(|x| x.as_bool()).unwrap_or(false)
        || v.get("background").and_then(|x| x.as_bool()).unwrap_or(false)
}

fn finish(lines: &mut Vec<LyricLine>, word_synced: bool) -> Option<Lyrics> {
    lines.retain(|l| !l.text.trim().is_empty());
    if lines.is_empty() {
        return None;
    }
    lines.sort_by_key(|l| l.start_ms);
    for i in 0..lines.len() {
        let next_start = lines.get(i + 1).map(|l| l.start_ms);
        let line = &mut lines[i];
        let last_word_end = line.words.iter().map(|w| w.end_ms).max().unwrap_or(0);
        line.end_ms = line.end_ms.max(last_word_end).max(line.start_ms + 200);
        if let Some(next) = next_start {
            if line.end_ms > next {
                line.end_ms = next;
            }
        }
        // Keep words inside the line and monotonic.
        let mut prev_end = line.start_ms;
        for w in line.words.iter_mut() {
            w.start_ms = w.start_ms.max(line.start_ms);
            w.end_ms = w.end_ms.max(w.start_ms + 40);
            if w.start_ms < prev_end {
                w.start_ms = prev_end;
                w.end_ms = w.end_ms.max(w.start_ms + 40);
            }
            prev_end = w.end_ms;
        }
    }
    let has_words = lines.iter().any(|l| !l.words.is_empty());
    Some(Lyrics { word_synced: word_synced && has_words, lines: std::mem::take(lines) })
}

/// LyricsPlus v2 response: `{ type: "Word" | "Line", lyrics: [{ time, duration, syllabus: [{ time, duration, text }] }] }`
pub fn parse_lyricsplus(v: &Value) -> Option<Lyrics> {
    let kind = value_str(v, "type").unwrap_or("Line");
    let arr = v.get("lyrics")?.as_array()?;
    let mut lines = Vec::new();
    for item in arr {
        let start = value_u64(item, "time")?;
        let duration = value_u64(item, "duration").unwrap_or(3000).max(200);
        let mut sylls: Vec<(String, u64, u64)> = Vec::new();
        let mut syll_text = String::new();
        if let Some(list) = item.get("syllabus").and_then(|s| s.as_array()) {
            for s in list {
                if is_background(s) {
                    continue;
                }
                let text = value_str(s, "text").unwrap_or("").to_string();
                let s_start = value_u64(s, "time").unwrap_or(start);
                let s_end = s_start + value_u64(s, "duration").unwrap_or(120).max(30);
                syll_text.push_str(&text);
                sylls.push((text, s_start, s_end));
            }
        }
        let given = value_str(item, "text").unwrap_or("").trim().to_string();
        let line_text = {
            let joined = syll_text.split_whitespace().collect::<Vec<_>>().join(" ");
            if joined.is_empty() { given.clone() } else { joined }
        };
        if line_text.is_empty() {
            continue;
        }
        let words = if sylls.is_empty() {
            vec![]
        } else {
            align_words(&line_text, &sylls, start, start + duration)
        };
        let text = if words.is_empty() { line_text } else { words.iter().map(|w| w.text.as_str()).collect::<Vec<_>>().join(" ") };
        lines.push(LyricLine { text, start_ms: start, end_ms: start + duration, words });
    }
    finish(&mut lines, kind.eq_ignore_ascii_case("word"))
}

/// LiriQo response: `primary.timed: [{ text, start, end, words: [{ text, start, end }] }]`
pub fn parse_liriqo(v: &Value) -> Option<Lyrics> {
    let primary = v.get("primary")?;
    let timed = primary.get("timed")?.as_array()?;
    let is_word = value_str(primary, "syncLevel").map(|s| s == "word").unwrap_or(false);
    let mut lines = Vec::new();
    for item in timed {
        let start = value_u64(item, "start")?;
        let end = value_u64(item, "end").unwrap_or(start + 3000).max(start + 200);
        let text = value_str(item, "text").unwrap_or("").trim().to_string();
        if text.is_empty() {
            continue;
        }
        let mut sylls: Vec<(String, u64, u64)> = Vec::new();
        if let Some(list) = item.get("words").and_then(|s| s.as_array()) {
            for w in list {
                let t = value_str(w, "text").unwrap_or("").to_string();
                if t.trim().is_empty() {
                    continue;
                }
                let s = value_u64(w, "start").unwrap_or(start);
                let e = value_u64(w, "end").unwrap_or(s + 120);
                sylls.push((t, s, e));
            }
        }
        let words = if sylls.is_empty() { vec![] } else { align_words(&text, &sylls, start, end) };
        let line_text = if words.is_empty() { text } else { words.iter().map(|w| w.text.as_str()).collect::<Vec<_>>().join(" ") };
        lines.push(LyricLine { text: line_text, start_ms: start, end_ms: end, words });
    }
    finish(&mut lines, is_word)
}

/// Plain LRC: `[mm:ss.xx] text`, with optional `[offset:ms]` and enhanced
/// word tags `<mm:ss.xx>` that give each word its own start time.
pub fn parse_lrc(body: &str) -> Option<Lyrics> {
    let mut offset_ms: i64 = 0;
    for row in body.lines() {
        let row = row.trim();
        if let Some(rest) = row.strip_prefix("[offset:") {
            if let Some(v) = rest.split(']').next() {
                if let Ok(n) = v.trim().parse::<i64>() {
                    offset_ms = n;
                }
            }
        }
    }
    let mut raw: Vec<(u64, String, Vec<(String, Option<u64>)>)> = Vec::new();
    for row in body.lines() {
        let row = row.trim();
        if !row.starts_with('[') {
            continue;
        }
        let mut stamps: Vec<u64> = Vec::new();
        let mut rest = row;
        while rest.starts_with('[') {
            let Some(close) = rest.find(']') else { break };
            let Some(ms) = parse_stamp(&rest[1..close]) else { break };
            stamps.push(ms);
            rest = rest[close + 1..].trim_start();
        }
        if stamps.is_empty() {
            continue;
        }
        let (plain, words) = split_enhanced(rest.trim());
        if plain.is_empty() {
            continue;
        }
        for ms in stamps {
            raw.push((ms, plain.clone(), words.clone()));
        }
    }
    if raw.is_empty() {
        return None;
    }
    let shift = |t: u64| -> u64 { (t as i64 - offset_ms).max(0) as u64 };
    let mut rows: Vec<(u64, String, Vec<(String, Option<u64>)>)> = raw
        .into_iter()
        .map(|(t, plain, words)| (shift(t), plain, words.into_iter().map(|(w, s)| (w, s.map(shift))).collect()))
        .collect();
    rows.sort_by_key(|(t, _, _)| *t);

    let mut lines = Vec::with_capacity(rows.len());
    let mut any_words = false;
    for i in 0..rows.len() {
        let (start, plain, ew) = &rows[i];
        let start = *start;
        let next = rows.get(i + 1).map(|(t, _, _)| *t).unwrap_or(start + 4000);
        let end = next.max(start + 300);
        let words = if ew.is_empty() { vec![] } else { timed_words(ew, start, end) };
        if words.len() > 1 {
            any_words = true;
        }
        let text = if words.is_empty() {
            plain.clone()
        } else {
            words.iter().map(|w| w.text.as_str()).collect::<Vec<_>>().join(" ")
        };
        lines.push(LyricLine { text, start_ms: start, end_ms: end, words });
    }
    finish(&mut lines, any_words)
}

/// Splits enhanced LRC text into plain text and words with their optional start.
fn split_enhanced(text: &str) -> (String, Vec<(String, Option<u64>)>) {
    fn flush(
        buf: &mut String,
        current: Option<u64>,
        plain: &mut String,
        words: &mut Vec<(String, Option<u64>)>,
    ) {
        for (k, w) in buf.split_whitespace().enumerate() {
            if !plain.is_empty() {
                plain.push(' ');
            }
            plain.push_str(w);
            words.push((w.to_string(), if k == 0 { current } else { None }));
        }
        buf.clear();
    }

    let mut plain = String::new();
    let mut words: Vec<(String, Option<u64>)> = Vec::new();
    let mut current: Option<u64> = None;
    let mut buf = String::new();
    let mut tagged = false;
    let mut i = 0usize;
    while i < text.len() {
        let ch = text[i..].chars().next().unwrap();
        if ch == '<' {
            if let Some(rel) = text[i..].find('>') {
                if let Some(ms) = parse_stamp(text[i + 1..i + rel].trim()) {
                    flush(&mut buf, current, &mut plain, &mut words);
                    current = Some(ms);
                    tagged = true;
                    i += rel + 1;
                    continue;
                }
            }
        }
        buf.push(ch);
        i += ch.len_utf8();
    }
    flush(&mut buf, current, &mut plain, &mut words);
    // A plain line has no word tags: keep the text as one timed line.
    if !tagged {
        return (text.split_whitespace().collect::<Vec<_>>().join(" "), Vec::new());
    }
    (plain, words)
}

/// Gives each word an even slice between its start and the next known start.
fn timed_words(ew: &[(String, Option<u64>)], start: u64, end: u64) -> Vec<LyricWord> {
    let n = ew.len();
    let mut out = Vec::with_capacity(n);
    let mut i = 0usize;
    let mut cur = start;
    while i < n {
        let group_start = ew[i].1.unwrap_or(cur).max(start);
        let mut j = i + 1;
        while j < n && ew[j].1.is_none() {
            j += 1;
        }
        let count = (j - i) as u64;
        let raw_next = if j < n { ew[j].1.unwrap_or(end) } else { end };
        let next_t = raw_next.max(group_start + 40 * count).min(end.max(group_start + 40));
        let span = (next_t - group_start).max(count * 40);
        for k in i..j {
            let s = group_start + (k - i) as u64 * span / count;
            let e = group_start + (k - i + 1) as u64 * span / count;
            out.push(LyricWord { text: ew[k].0.clone(), start_ms: s, end_ms: e.max(s + 20) });
        }
        cur = next_t;
        i = j;
    }
    out
}

fn parse_stamp(s: &str) -> Option<u64> {
    let mut parts = s.split(':');
    let mm: u64 = parts.next()?.trim().parse().ok()?;
    let rest = parts.next()?;
    let (ss, frac) = match rest.split_once('.') {
        Some((a, b)) => (a, b),
        None => (rest, ""),
    };
    let ss: u64 = ss.trim().parse().ok()?;
    let frac_ms = match frac.len() {
        0 => 0,
        1 => frac.parse::<u64>().ok()? * 100,
        2 => frac.parse::<u64>().ok()? * 10,
        _ => frac[..3].parse::<u64>().ok()?,
    };
    Some(mm * 60_000 + ss * 1000 + frac_ms)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aligns_split_syllables() {
        let syllables = vec![
            ("e".to_string(), 1000, 1100),
            ("nough".to_string(), 1100, 1400),
            (" time".to_string(), 1400, 1700),
        ];
        let words = align_words("enough time", &syllables, 1000, 1700);
        assert_eq!(words.len(), 2);
        assert_eq!(words[0].text, "enough");
        assert_eq!(words[0].start_ms, 1000);
        assert_eq!(words[0].end_ms, 1400);
        assert_eq!(words[1].text, "time");
    }

    #[test]
    fn parses_lrc() {
        let l = parse_lrc("[00:01.50] First line\n[00:04.000] Second line\n").unwrap();
        assert_eq!(l.lines.len(), 2);
        assert_eq!(l.lines[0].start_ms, 1500);
        assert!(!l.word_synced);
    }

    #[test]
    fn parses_enhanced_lrc_words() {
        let body = "[offset:500]\n[00:01.00]<00:01.00> Hello <00:01.50> big <00:02.20> world <00:03.00>\n[00:04.00] plain line\n";
        let l = parse_lrc(body).unwrap();
        assert!(l.word_synced);
        assert_eq!(l.lines.len(), 2);
        assert_eq!(l.lines[0].start_ms, 500);
        let words = &l.lines[0].words;
        assert_eq!(words.len(), 3);
        assert_eq!(words[0].start_ms, 500);
        assert_eq!(words[1].start_ms, 1000);
        assert_eq!(words[2].start_ms, 1700);
        assert!(l.lines[1].words.is_empty());
    }

    #[test]
    fn parses_lyricsplus_word_sync() {
        let v: Value = serde_json::from_str(
            r#"{"type":"Word","lyrics":[{"time":27395,"duration":1565,"text":"I been tryna call","syllabus":[{"time":27395,"duration":154,"text":"I "},{"time":27549,"duration":191,"text":"been "},{"time":27740,"duration":337,"text":"tryna "},{"time":28077,"duration":883,"text":"call"}]}]}"#,
        )
        .unwrap();
        let l = parse_lyricsplus(&v).unwrap();
        assert!(l.word_synced);
        assert_eq!(l.lines[0].words.len(), 4);
        assert_eq!(l.lines[0].words[3].text, "call");
        assert_eq!(l.lines[0].words[3].start_ms, 28077);
    }
}
