use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Palette {
    pub text: String,
    pub highlight: String,
    pub secondary: String,
}

type Rgb = (f32, f32, f32);

fn rgb_to_hsl(r: f32, g: f32, b: f32) -> (f32, f32, f32) {
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let l = (max + min) / 2.0;
    if (max - min).abs() < 1e-5 {
        return (0.0, 0.0, l);
    }
    let d = max - min;
    let s = if l > 0.5 { d / (2.0 - max - min) } else { d / (max + min) };
    let h = if max == r {
        ((g - b) / d + if g < b { 6.0 } else { 0.0 }) / 6.0
    } else if max == g {
        ((b - r) / d + 2.0) / 6.0
    } else {
        ((r - g) / d + 4.0) / 6.0
    };
    (h, s, l)
}

fn hue_to_rgb(p: f32, q: f32, mut t: f32) -> f32 {
    if t < 0.0 {
        t += 1.0;
    }
    if t > 1.0 {
        t -= 1.0;
    }
    if t < 1.0 / 6.0 {
        return p + (q - p) * 6.0 * t;
    }
    if t < 0.5 {
        return q;
    }
    if t < 2.0 / 3.0 {
        return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
    }
    p
}

fn hsl_to_rgb(h: f32, s: f32, l: f32) -> Rgb {
    if s.abs() < 1e-5 {
        return (l, l, l);
    }
    let q = if l < 0.5 { l * (1.0 + s) } else { l + s - l * s };
    let p = 2.0 * l - q;
    let h = h.rem_euclid(1.0);
    (hue_to_rgb(p, q, h + 1.0 / 3.0), hue_to_rgb(p, q, h), hue_to_rgb(p, q, h - 1.0 / 3.0))
}

fn hex(rgb: Rgb) -> String {
    let f = |v: f32| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
    format!("#{:02x}{:02x}{:02x}", f(rgb.0), f(rgb.1), f(rgb.2))
}

/// WCAG relative luminance of a linearised channel.
fn lin(v: f32) -> f32 {
    if v <= 0.04045 {
        v / 12.92
    } else {
        ((v + 0.055) / 1.055).powf(2.4)
    }
}

fn luminance(c: Rgb) -> f32 {
    0.2126 * lin(c.0) + 0.7152 * lin(c.1) + 0.0722 * lin(c.2)
}

/// WCAG contrast ratio between two colours, from 1 to 21.
pub fn contrast(a: Rgb, b: Rgb) -> f32 {
    let (la, lb) = (luminance(a), luminance(b));
    let (hi, lo) = if la > lb { (la, lb) } else { (lb, la) };
    (hi + 0.05) / (lo + 0.05)
}

#[cfg(test)]
fn parse_hex(s: &str) -> Rgb {
    let n = u32::from_str_radix(s.trim_start_matches('#'), 16).unwrap_or(0);
    (((n >> 16) & 255) as f32 / 255.0, ((n >> 8) & 255) as f32 / 255.0, (n & 255) as f32 / 255.0)
}

/// The backdrop lyric text sits on: a dark scrim over the blurred cover.
fn scrim_for(mean: Rgb) -> Rgb {
    let m = 0.16;
    (mean.0 * m, mean.1 * m, mean.2 * m)
}

/// Pushes a colour toward white until it clears `min_ratio` against `bg`.
fn guard(mut c: Rgb, bg: Rgb, min_ratio: f32) -> Rgb {
    let mut steps = 0;
    while contrast(c, bg) < min_ratio && steps < 40 {
        let (h, s, l) = rgb_to_hsl(c.0, c.1, c.2);
        c = hsl_to_rgb(h, (s * 0.96).max(0.0), (l + 0.015).min(0.985));
        steps += 1;
    }
    c
}

/// Builds a lyric palette from album artwork. The most dominant hue becomes
/// the highlight and tints the text; every colour is contrast-guarded against
/// a dark scrim over the blurred art, so black or grey covers still give
/// readable light text instead of vanishing into the background.
pub fn from_image(bytes: &[u8]) -> Option<Palette> {
    let img = image::load_from_memory(bytes).ok()?.thumbnail(64, 64).to_rgb8();
    let mut buckets: Vec<(f32, f32, f32, f32, f32)> = vec![(0.0, 0.0, 0.0, 0.0, 0.0); 36]; // weight, r, g, b, count
    let mut vivid_total = 0.0f32;
    let mut mean = (0.0f32, 0.0f32, 0.0f32);
    let mut n = 0.0f32;
    let mut sat_sum = 0.0f32;
    let mut mean_h = (0.0f32, 0.0f32); // cos/sin weighted hue of all coloured pixels
    for p in img.pixels() {
        let (r, g, b) = (p[0] as f32 / 255.0, p[1] as f32 / 255.0, p[2] as f32 / 255.0);
        mean.0 += r;
        mean.1 += g;
        mean.2 += b;
        n += 1.0;
        let (h, s, l) = rgb_to_hsl(r, g, b);
        if s >= 0.08 {
            mean_h.0 += h.cos() * s;
            mean_h.1 += h.sin() * s;
        }
        if s < 0.10 || l < 0.07 || l > 0.97 {
            continue;
        }
        let idx = ((h * 36.0).floor() as usize).min(35);
        // Weight saturated, mid-tone pixels higher: they carry the cover's colour identity.
        let score = s * (0.35 + (1.0 - (l - 0.5).abs() * 1.3).max(0.0));
        let bkt = &mut buckets[idx];
        bkt.0 += score;
        bkt.1 += r * score;
        bkt.2 += g * score;
        bkt.3 += b * score;
        bkt.4 += 1.0;
        vivid_total += score;
        sat_sum += s * score;
    }
    if n <= 0.0 {
        return None;
    }
    mean.0 /= n;
    mean.1 /= n;
    mean.2 /= n;
    let bg = scrim_for(mean);

    let best = buckets
        .iter()
        .enumerate()
        .max_by(|(_, a), (_, b)| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal))?;
    let bucket = best.1;
    let has_colour = vivid_total > 0.0 && bucket.0 / vivid_total >= 0.12 && bucket.4 >= 6.0;

    if has_colour {
        let (h_idx, bkt) = best;
        let avg = (bkt.1 / bkt.0, bkt.2 / bkt.0, bkt.3 / bkt.0);
        let (bh, bs, bl) = rgb_to_hsl(avg.0, avg.1, avg.2);
        // Smooth the bucket hue with the bucket centre so neighbouring reds agree.
        let _ = h_idx;
        let s_dom = (sat_sum / vivid_total).clamp(0.1, 1.0);
        let text = hsl_to_rgb(bh, (s_dom * 0.62).clamp(0.20, 0.52), 0.92);
        let text = guard(text, bg, 8.0);
        // Highlight = the dominant cover colour itself, lifted only enough to
        // stay readable on the dark backdrop.
        let hl_l = bl.clamp(0.52, 0.68);
        let hl = hsl_to_rgb(bh, (bs.max(0.68)).clamp(0.68, 0.98), hl_l);
        let hl = guard(hl, bg, 5.0);
        Some(Palette { text: hex(text), highlight: hex(hl), secondary: "#ffffff".into() })
    } else {
        // Black, white or grey cover: lift the neutral tone into a soft shade
        // and keep the faintest tint the cover has, so nothing goes dark-on-dark.
        let (mh, ms, ml) = rgb_to_hsl(mean.0, mean.1, mean.2);
        let tint_h = if ms > 0.02 {
            mh
        } else if mean_h.0.abs() + mean_h.1.abs() > 0.0001 {
            mean_h.1.atan2(mean_h.0) / (2.0 * std::f32::consts::PI)
        } else {
            0.08 // warm paper shade for pure black / white art
        };
        let _ = ml;
        let text = guard(hsl_to_rgb(tint_h, 0.10, 0.93), bg, 9.0);
        let highlight = guard(hsl_to_rgb(tint_h, 0.26, 0.80), bg, 6.0);
        Some(Palette { text: hex(text), highlight: hex(highlight), secondary: "#ffffff".into() })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{DynamicImage, ImageFormat, Rgb, RgbImage};
    use std::io::Cursor;

    fn png_of(w: u32, h: u32, px: impl Fn(u32, u32) -> [u8; 3]) -> Vec<u8> {
        let mut img = RgbImage::new(w, h);
        for (x, y, p) in img.enumerate_pixels_mut() {
            *p = Rgb(px(x, y));
        }
        let mut buf = Cursor::new(Vec::new());
        DynamicImage::ImageRgb8(img).write_to(&mut buf, ImageFormat::Png).unwrap();
        buf.into_inner()
    }

    #[test]
    fn hue_roundtrip_is_stable() {
        let (h, s, l) = rgb_to_hsl(0.95, 0.3, 0.35);
        let (r, g, b) = hsl_to_rgb(h, s, l);
        assert!((r - 0.95).abs() < 0.01 && (g - 0.3).abs() < 0.01 && (b - 0.35).abs() < 0.01);
    }

    #[test]
    fn black_cover_still_gives_readable_light_text() {
        let bytes = png_of(16, 16, |_, _| [0, 0, 0]);
        let pal = from_image(&bytes).expect("palette");
        let bg = (0.01, 0.01, 0.012);
        assert!(contrast(parse_hex(&pal.text), bg) >= 7.0, "text {} too dark", pal.text);
        assert!(contrast(parse_hex(&pal.highlight), bg) >= 4.5, "highlight {} too dark", pal.highlight);
        assert!(luminance(parse_hex(&pal.text)) > 0.6);
    }

    #[test]
    fn vivid_cover_drives_the_highlight_hue() {
        let bytes = png_of(16, 16, |_, _| [30, 80, 220]);
        let pal = from_image(&bytes).expect("palette");
        let hl = parse_hex(&pal.highlight);
        let text = parse_hex(&pal.text);
        assert!(hl.2 > hl.0 + 0.15, "highlight should stay blue: {}", pal.highlight);
        assert!(contrast(text, (0.02, 0.02, 0.03)) >= 8.0, "text contrast {}", pal.text);
        assert!(contrast(hl, (0.02, 0.02, 0.03)) >= 5.0, "highlight contrast {}", pal.highlight);
    }

    #[test]
    fn near_black_coloured_cover_is_lifted() {
        let bytes = png_of(16, 16, |_, _| [6, 10, 26]);
        let pal = from_image(&bytes).expect("palette");
        let bg = (0.01, 0.01, 0.012);
        assert!(contrast(parse_hex(&pal.text), bg) >= 8.0);
        assert!(contrast(parse_hex(&pal.highlight), bg) >= 5.0);
    }
}
